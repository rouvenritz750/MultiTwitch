// Grenzwacht – Rechenhilfen für Animationen: Kurven, Zwei-Knochen-IK und der Haltungsbauer.
//
// Achsen (three.js / GLB): Y oben, Figur schaut nach +Z, linke Körperseite = +X. Alle Knochen haben in der Ruhepose
// (A-Pose) die Drehung 0; eine lokale Drehung wirkt also immer um figurfeste Achsen des Elternknochens.
// Vorzeichen um X: Rumpf nach vorn +, Bein nach vorn −, Knie beugen +. Um Y: + dreht nach links. Um Z: + kippt nach rechts.
//
// Haltung.fertig() → { wurzel:[x,y,z] (Versatz des Beckens zur Ruhepose), knochen:{name:Quaternion}, … }
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion;
export const v = (x = 0, y = 0, z = 0) => new V(x, y, z);
export const GRAD = Math.PI / 180;
export const X = v(1, 0, 0), Y = v(0, 1, 0), Z = v(0, 0, 1);

// ------------------------------------------------------------------ Zahlen und Kurven
export const klemme = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const misch = (a, b, t) => a + (b - a) * t;
export const weich = (a, b, x) => { const t = klemme((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const weicher = (a, b, x) => { const t = klemme((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
export const welle = (p, n = 1, versatz = 0) => Math.sin((p * n + versatz) * Math.PI * 2);
export const frakt = x => x - Math.floor(x);
export const drehX = g => new Q().setFromAxisAngle(X, g * GRAD);
export const drehY = g => new Q().setFromAxisAngle(Y, g * GRAD);
export const drehZ = g => new Q().setFromAxisAngle(Z, g * GRAD);
// erst seitlich kippen, dann vor/zurück neigen, dann drehen (Grad)
export const drehung = (neigen, drehen = 0, kippen = 0) => drehY(drehen).multiply(drehX(neigen)).multiply(drehZ(kippen));

// Glatte Kurve durch Schlüsselwerte [[zeit, wert|[werte]|Quaternion], …]. Gleiche Nachbarwerte werden gehalten, es
// gibt kein Überschwingen über die Schlüssel hinaus. periode > 0: der Verlauf schließt sich nahtlos (Lage und Tempo).
export function kurve(schluessel, periode = 0) {
  const istQ = schluessel[0][1] instanceof Q, istV = schluessel[0][1] instanceof V;
  let ks = schluessel.map(([t, w]) => [t, istQ ? [w.x, w.y, w.z, w.w] : istV ? [w.x, w.y, w.z] : Array.isArray(w) ? w : [w]]);
  const einzeln = !istQ && !istV && !Array.isArray(schluessel[0][1]);
  if (istQ) for (let i = 1; i < ks.length; i++) { const a = ks[i - 1][1], b = ks[i][1]; if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) ks[i][1] = b.map(x => -x); }
  const n = ks.length, dim = ks[0][1].length;
  if (periode) {
    const zu = (k, d) => { let w = k[1]; if (istQ) { const r = ks[d > 0 ? n - 1 : 0][1]; if (w[0] * r[0] + w[1] * r[1] + w[2] * r[2] + w[3] * r[3] < 0) w = w.map(x => -x); } return [k[0] + d * periode, w]; };
    const vorn = [zu(ks[n - 2 < 0 ? 0 : n - 2], -1), zu(ks[n - 1], -1)], hinten = [zu(ks[0], 1), zu(ks[Math.min(1, n - 1)], 1)];
    ks = [...vorn, ...ks, ...hinten];
  }
  const m = ks.length, tang = ks.map((k, i) => {
    if (i === 0 || i === m - 1) return new Array(dim).fill(0);
    const h0 = k[0] - ks[i - 1][0], h1 = ks[i + 1][0] - k[0];
    return k[1].map((w, j) => {
      const s0 = (w - ks[i - 1][1][j]) / h0, s1 = (ks[i + 1][1][j] - w) / h1;
      if (istQ) return (s0 * h1 + s1 * h0) / (h0 + h1);
      if (s0 * s1 <= 0) return 0;
      return 3 * (h0 + h1) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1);
    });
  });
  return t => {
    if (periode) { t = t - Math.floor((t - schluessel[0][0]) / periode) * periode; }
    let i = 0;
    while (i < m - 2 && t > ks[i + 1][0]) i++;
    const h = ks[i + 1][0] - ks[i][0], u = klemme((t - ks[i][0]) / h), u2 = u * u, u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = -2 * u3 + 3 * u2, d = (u3 - u2) * h;
    const o = new Array(dim);
    for (let j = 0; j < dim; j++) o[j] = a * ks[i][1][j] + b * tang[i][j] + c * ks[i + 1][1][j] + d * tang[i + 1][j];
    return einzeln ? o[0] : istQ ? new Q(o[0], o[1], o[2], o[3]).normalize() : istV ? new V(o[0], o[1], o[2]) : o;
  };
}

// ------------------------------------------------------------------ Drehungen aus Richtungen
const _m = new THREE.Matrix4();
// Drehung, deren Z-Achse nach „richtung“ zeigt und deren Y-Achse möglichst nah an „oben“ liegt
export function rahmen(richtung, oben) {
  const z = richtung.clone().normalize(), x = new V().crossVectors(oben, z).normalize(), y = new V().crossVectors(z, x);
  return new Q().setFromRotationMatrix(_m.makeBasis(x, y, z));
}
// Drehung, die das Paar (Richtung a, Achse h) der Ruhepose auf (b, k) der Zielpose dreht
export function paarDrehung(a, h, b, k) { return rahmen(b, k).multiply(rahmen(a, h).invert()); }
export const minimalDrehung = (a, b) => new Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
// Q = schwung · drall, drall um die Achse a
export function zerlege(q, a) {
  const p = q.x * a.x + q.y * a.y + q.z * a.z;
  const drall = new Q(a.x * p, a.y * p, a.z * p, q.w);
  if (drall.lengthSq() < 1e-9) drall.identity(); else drall.normalize();
  if (drall.w < 0) drall.set(-drall.x, -drall.y, -drall.z, -drall.w);
  return { schwung: q.clone().multiply(drall.clone().invert()), drall };
}
const EINS = new Q();
export const anteil = (q, t) => EINS.clone().slerp(q.w < 0 ? new Q(-q.x, -q.y, -q.z, -q.w) : q, t);

// ------------------------------------------------------------------ Zwei-Knochen-IK
// Wurzelgelenk p, Längen l1/l2, Ziel, pol = Richtung, in die das Mittelgelenk (Ellbogen, Knie) zeigen soll.
// Liefert Richtungen von Ober- und Unterglied sowie das Mittelgelenk. Unerreichbare Ziele werden weich begrenzt.
export function zweiKnochen(p, l1, l2, ziel, pol) {
  const d = ziel.clone().sub(p); let L = d.length();
  const r = d.clone().divideScalar(L || 1), max = (l1 + l2) * 0.9995, min = Math.abs(l1 - l2) + 0.02;
  const erreicht = L <= max && L >= min; L = klemme(L, min, max);
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const s = pol.clone().addScaledVector(r, -pol.dot(r));
  if (s.lengthSq() < 1e-8) s.set(r.y, -r.x, 0.001);
  s.normalize();
  const mitte = p.clone().addScaledVector(r, a).addScaledVector(s, h), ende = p.clone().addScaledVector(r, L);
  return { oben: mitte.clone().sub(p).normalize(), unten: ende.clone().sub(mitte).normalize(), mitte, ende, seite: s, erreicht };
}

// ------------------------------------------------------------------ Haltungsbauer
const FINGER = ['zeige', 'mittel', 'ring', 'klein'];
export class Haltung {
  // rig: { p: {name: Vector3 Gelenk in Ruhe}, eltern: {name: name} } – kommt aus skelett.js (rigAus)
  constructor(rig) { this.rig = rig; this.lokal = {}; this.wurzel = v(); this.cache = new Map(); this.extra = {}; }
  versetze(x, y, z) { this.wurzel.set(x, y, z); this.cache.clear(); return this; }
  setze(name, q) { if (this.rig.p[name]) { this.lokal[name] = q.clone(); this.cache.clear(); } return this; }
  zusatz(name, q) { return this.setze(name, (this.lokal[name] || EINS).clone().multiply(q)); }
  // Weltlage (im Figurraum) eines Knochens: { p, q }
  welt(name) {
    let w = this.cache.get(name); if (w) return w;
    const e = this.rig.eltern[name], r = this.rig.p[name], l = this.lokal[name] || EINS;
    if (!e) w = { p: r.clone().add(this.wurzel), q: l.clone() };
    else { const E = this.welt(e); w = { p: r.clone().sub(this.rig.p[e]).applyQuaternion(E.q).add(E.p), q: E.q.clone().multiply(l) }; }
    this.cache.set(name, w); return w;
  }
  // Drehung eines Knochens im Figurraum vorgeben
  setzeWelt(name, q) { const E = this.welt(this.rig.eltern[name]).q; return this.setze(name, E.clone().invert().multiply(q)); }
  // Punkt der Ruhepose, der fest am Knochen sitzt, in der jetzigen Haltung
  punkt(name, ruhe) { const w = this.welt(name); return ruhe.clone().sub(this.rig.p[name]).applyQuaternion(w.q).add(w.p); }

  // Bein: Knöchelziel, Fußdrehung (Figurraum), Knierichtung
  bein(s, knoechel, fussQ, pol) {
    const R = this.rig, o = 'oberschenkel_' + s, u = 'unterschenkel_' + s, f = 'fuss_' + s;
    const B = R.bein[s], P = this.welt(o).p, k = zweiKnochen(P, B.l1, B.l2, knoechel, pol);
    const h = new V().crossVectors(k.seite, k.oben).normalize();           // Kniebeugeachse (Ruhe: +X)
    this.setzeWelt(o, paarDrehung(B.d1, B.achse, k.oben, h));
    this.setzeWelt(u, paarDrehung(B.d2, B.achse, k.unten, h));
    this.setzeWelt(f, fussQ);
    return k;
  }
  // Fuß auf dem Boden: Ballenpunkt (x, z), Blickwinkel (Grad, 0 = +Z), Ferse hoch (Grad, Drehpunkt Ballen) oder
  // Fußspitze hoch (negativ, Drehpunkt Ferse), Höhe über dem Boden. Setzt Bein-IK, Fuß und Zehen.
  fuss(s, { x, z, winkel = 0, abroll = 0, hoch = 0, knie = null, zehen = null, kippen = 0 }) {
    const R = this.rig, kn = R.p['fuss_' + s], bal = R.ballen[s], fer = R.ferse[s];
    const dreh = drehY(winkel), neig = drehX(abroll).premultiply(drehZ(kippen)), q = dreh.clone().multiply(neig);
    const dp = abroll >= 0 ? bal : fer;                                    // Drehpunkt auf dem Boden
    const boden = v(x, hoch, z).add(dp.clone().sub(bal).applyQuaternion(dreh));
    const kp = kn.clone().sub(dp).applyQuaternion(q).add(boden);
    const pol = knie || v(0, 0, 1).applyQuaternion(dreh);
    const k = this.bein(s, kp, q, pol);
    const z0 = zehen ?? (abroll > 0 ? -abroll : 0);                        // Zehen bleiben beim Abrollen flach
    this.setze('zehen_' + s, drehX(z0));
    (this.extra.fuesse ||= {})[s] = { p: kp, q, pol: pol.clone(), zehen: z0, erreicht: k.erreicht };
    return k;
  }
  // Arm: Handgelenkziel, Ellbogenrichtung, Handdrehung (Figurraum, null = locker in Verlängerung des Unterarms)
  arm(s, gelenk, pol, handQ = null, handDrall = 0, handBeuge = null) {
    const A = this.rig.arm[s], P = this.welt('oberarm_' + s).p, k = zweiKnochen(P, A.l1, A.l2, gelenk, pol);
    this.armRichtungen(s, k.oben, k.unten, new V().crossVectors(k.oben, k.seite).multiplyScalar(-1), handQ, handDrall, handBeuge);
    return k;
  }
  // achse = Beugeachse (Unterarm entsteht aus dem Oberarm durch Drehung um +achse)
  armRichtungen(s, oben, unten, achse, handQ = null, handDrall = 0, handBeuge = null) {
    const A = this.rig.arm[s], h = achse.clone().addScaledVector(oben, -achse.dot(oben)).normalize();
    this.setzeWelt('oberarm_' + s, paarDrehung(A.d1, A.achse, oben, h));
    this.setzeWelt('unterarm_' + s, paarDrehung(A.d2, A.achse, unten, h));
    if (handQ) this.setzeWelt('hand_' + s, handQ);
    else {
      const q = new Q().setFromAxisAngle(A.d2, handDrall * GRAD); if (handBeuge) q.multiply(handBeuge);
      this.setze('hand_' + s, q);
    }
  }
  // Arm über Winkel (Grad): vor = Oberarm nach vorn, ab = seitlich abgespreizt, dreh = Drehung um die Oberarmachse
  // (+ = Unterarm nach innen vor den Körper), ellbogen = Beugung, drall = Unterarmdrehung (+ = Daumen nach innen).
  // Bezug ist der Elternknochen des Arms (Brustkorb), nicht die Welt. Null = Arm hängt gerade herab.
  armWinkel(s, { vor = 0, ab = 8, dreh = 0, ellbogen = 15, drall = 0, hand = null }) {
    const sg = s === 'l' ? 1 : -1, E = this.welt(this.rig.eltern['oberarm_' + s]).q;
    const q = drehX(-vor).multiply(drehZ(ab * sg)).multiply(drehY(-dreh * sg));
    const oben = v(0, -1, 0).applyQuaternion(q), achse = v(-1, 0, 0).applyQuaternion(q);
    const unten = oben.clone().applyAxisAngle(achse, ellbogen * GRAD);
    for (const r of [oben, unten, achse]) r.applyQuaternion(E);
    this.armRichtungen(s, oben, unten, achse, null, drall * sg, hand);
  }
  // Finger krümmen (Grad je Glied). f: Zahl für alle oder { zeige:[a,b,c], … , daumen:[a,b,c] }
  finger(s, f) {
    const F = this.rig.finger?.[s]; if (!F) return;
    for (const n of FINGER) {
      const k = typeof f === 'number' ? [f, f * 1.15, f * 0.8] : f[n]; if (!k) continue;
      for (let i = 0; i < 3; i++) {
        let q = new Q().setFromAxisAngle(F[n].achse, k[i] * GRAD);
        if (i === 0 && k[3]) q = new Q().setFromAxisAngle(F[n].spreiz, k[3] * GRAD).multiply(q);
        this.setze(`finger_${n}${i + 1}_${s}`, q);
      }
    }
    const d = typeof f === 'number' ? [f * 0.25, f * 0.3, f * 0.35] : f.daumen;
    if (d) for (let i = 0; i < 3; i++) {
      let q = new Q().setFromAxisAngle(F.daumen.achse, d[i] * GRAD);
      if (i === 0 && d[3]) q = new Q().setFromAxisAngle(F.daumen.spreiz, d[3] * GRAD).multiply(q);
      this.setze(`daumen${i + 1}_${s}`, q);
    }
  }
  fertig(mehr = {}) { return { wurzel: [this.wurzel.x, this.wurzel.y, this.wurzel.z], knochen: this.lokal, ...this.extra, ...mehr }; }
}

// ------------------------------------------------------------------ Hand
// Auflagepunkt der Sehne im Endglied (Ruhepose): Beugeseite des letzten Fingergelenks
export function hakenRuhe(rig, s, f) {
  const p = rig.p, F = rig.finger[s][f], d = p[`finger_${f}4_${s}`].clone().sub(p[`finger_${f}3_${s}`]).normalize();
  const innen = new V().crossVectors(F.achse, d).normalize();
  return p[`finger_${f}3_${s}`].clone().addScaledVector(d, 0.004).addScaledVector(innen, 0.0095);
}
// Handrahmen der Ruhepose: lang (Handgelenk → Finger), ruecken, hoch (kleiner Finger → Zeigefinger)
export function handRahmen(rig, s) {
  const A = rig.arm[s], ruecken = A.ruecken.clone(), lang = A.lang.clone(), p = rig.p;
  const hoch = p[`finger_zeige1_${s}`].clone().sub(p[`finger_klein1_${s}`]); hoch.addScaledVector(lang, -hoch.dot(lang)).normalize(); ruecken.addScaledVector(lang, -ruecken.dot(lang)).addScaledVector(hoch, -ruecken.dot(hoch)).normalize();
  return { lang, hoch, ruecken };
}
