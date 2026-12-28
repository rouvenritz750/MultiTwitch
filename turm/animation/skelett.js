// Grenzwacht – Skelett und weiche Gewichte für Sculta-Figuren.
//
//   const satz  = await ladeBausatz({ ordner:'modelle/mensch/', koerper:'koerper.glb', teile:['haare1.glb', …], waffe:'waffe1.glb' });
//   const figur = neueFigur(satz);            // eigene Knochen, Geometrie und Material werden geteilt
//   szene.add(figur.objekt);  figur.anwenden(pose);   // pose aus clips-*.js (reine Funktion der Phase)
//
// Grundregeln
// - Gewichte entstehen nur aus der Lage des Punktes in der Ruhepose und der für das Teil erlaubten Gelenkkette
//   (Teilname). Nachbarteile und Kleidung bekommen am selben Ort dieselben Gewichte und laufen ohne Risse mit.
// - An Schulter, Hüfte, Ellbogen und Knie gibt es Hilfsknochen mit Teilwinkeln, Verdrehungen werden über die Gliedlänge
//   verteilt. Das hält das Volumen, obwohl die Grafikkarte nur lineares Skinning rechnet. Clips kennen nur Hauptknochen.
// - Teile gleicher Oberflächenart werden zu einem Netz zusammengefasst (Farbe, Metall, Rauheit als Punktwerte):
//   höchstens fünf Zeichenaufrufe je Figur plus Sehne.
import * as THREE from 'three';
import { ladeGlb } from '../glb.js';
import { klemme, weich, zerlege, anteil, hakenRuhe, handRahmen, rahmen } from './ik.js';
export { hakenRuhe, handRahmen };

const V = THREE.Vector3, Q = THREE.Quaternion;
const SEITEN = ['l', 'r'], FINGER = ['zeige', 'mittel', 'ring', 'klein'], OBEN = new V(0, 1, 0), QUER = new V(1, 0, 0);
const BART = { straenge: ['mitte', 'l', 'r'], stellen: [0.08, 0.36, 0.64, 0.98] };   // Gelenkstellen entlang der Stranglänge

// ------------------------------------------------------------------ Gelenke → Rig
// gelenke.json: Name → [x,y,z] in Sculta-Koordinaten (Meter, Z oben, Blick −Y). Fehlende Zusatzgelenke werden ergänzt.
export function rigAus(gelenke) {
  const p = {}, eltern = {};
  for (const [n, [x, y, z]] of Object.entries(gelenke)) p[n] = new V(x, z, -y);
  const zw = (a, b, t) => p[a].clone().lerp(p[b], t);
  p.brust ||= zw('rumpf', 'hals', 0.36);
  for (const s of SEITEN) {
    const sg = s === 'l' ? 1 : -1;
    p['schluessel_' + s] ||= new V(sg * 0.029, p['oberarm_' + s].y - 0.002, p['oberarm_' + s].z + 0.03);
    p['zehen_' + s] ||= new V(p['fuss_' + s].x, 0.02, p['fuss_' + s].z + 0.143);
  }
  const E = { becken: null, rumpf: 'becken', brust: 'rumpf', hals: 'brust', kopf: 'hals' };
  if (p.kiefer) E.kiefer = 'kopf';
  for (const s of SEITEN) {
    Object.assign(E, { ['schluessel_' + s]: 'brust', ['oberarm_' + s]: 'schluessel_' + s, ['unterarm_' + s]: 'oberarm_' + s, ['hand_' + s]: 'unterarm_' + s,
      ['oberschenkel_' + s]: 'becken', ['unterschenkel_' + s]: 'oberschenkel_' + s, ['fuss_' + s]: 'unterschenkel_' + s, ['zehen_' + s]: 'fuss_' + s });
    if (p['auge_' + s]) E['auge_' + s] = 'kopf';
    if (p['finger_zeige1_' + s]) for (const f of [...FINGER.map(x => 'finger_' + x), 'daumen'])
      for (let i = 1; i <= 3; i++) E[`${f}${i}_${s}`] = i === 1 ? 'hand_' + s : `${f}${i - 1}_${s}`;
  }
  const rig = { p, eltern: E, bein: {}, arm: {}, ballen: {}, ferse: {}, finger: {} };
  for (const s of SEITEN) {
    const glied = (a, b, c, achse) => {
      const d1 = p[b + s].clone().sub(p[a + s]), d2 = p[c + s].clone().sub(p[b + s]), l1 = d1.length(), l2 = d2.length();
      d1.normalize(); d2.normalize();
      return { d1, d2, l1, l2, achse: achse || new V().crossVectors(d1, d2).normalize() };
    };
    rig.arm[s] = glied('oberarm_', 'unterarm_', 'hand_');
    rig.bein[s] = glied('oberschenkel_', 'unterschenkel_', 'fuss_', new V(1, 0, 0));
    const f = p['fuss_' + s], z = p['zehen_' + s];
    rig.ballen[s] = new V(z.x, 0, z.z); rig.ferse[s] = new V(f.x, 0, f.z - 0.046);
    if (E['finger_zeige1_' + s]) {
      const F = rig.finger[s] = {}, k = n => p[`${n}_${s}`];
      // Handrücken: senkrecht zu Fingerrichtung und Knöchelreihe, vom Daumen weg gerichtet
      const lang = k('finger_mittel2').clone().sub(p['hand_' + s]).normalize();
      const quer = k('finger_klein1').clone().sub(k('finger_zeige1')).normalize();
      const ruecken = new V().crossVectors(quer, lang).normalize();
      if (ruecken.dot(k('daumen2').clone().sub(k('finger_zeige1'))) > 0) ruecken.negate();
      rig.arm[s].ruecken = ruecken; rig.arm[s].lang = lang;
      for (const n of FINGER) {
        const d = k(`finger_${n}3`).clone().sub(k(`finger_${n}1`)).normalize();
        F[n] = { achse: new V().crossVectors(d, ruecken).normalize().negate(), spreiz: ruecken.clone(), richtung: d };
        // +Beugung führt die Kuppe zur Handfläche (von −ruecken weg geprüft)
        if (d.clone().applyAxisAngle(F[n].achse, 0.3).dot(ruecken) > d.dot(ruecken)) F[n].achse.negate();
      }
      const dd = k('daumen3').clone().sub(k('daumen1')).normalize(), zu = k('finger_mittel1').clone().sub(k('daumen1'));
      const a = new V().crossVectors(dd, zu).normalize();
      F.daumen = { achse: a, spreiz: ruecken.clone(), richtung: dd };
    }
  }
  return rig;
}

// ------------------------------------------------------------------ Hilfsknochen
// Teilwinkel zwischen Eltern- und Kindknochen; werden in anwenden() aus den Hauptknochen berechnet.
function hilfsknochen(rig) {
  const h = [], p = rig.p;
  for (const s of SEITEN) {
    const S = 'schluessel_' + s, O = 'oberarm_' + s, U = 'unterarm_' + s, H = 'hand_' + s, A = rig.arm[s];
    const arm = f => k => { const z = zerlege(k(O), A.d1); return f(z.schwung, z.drall); };
    h.push(['schulter1_' + s, S, p[O], arm(sw => anteil(sw, 1 / 3))], ['schulter2_' + s, S, p[O], arm(sw => anteil(sw, 2 / 3))],
      ['oberarm0_' + s, S, p[O], arm(sw => sw)], ['oberarm1_' + s, S, p[O], arm((sw, dr) => sw.clone().multiply(anteil(dr, 0.5)))]);
    h.push(['ellbogen1_' + s, O, p[U], k => anteil(k(U), 1 / 3)], ['ellbogen2_' + s, O, p[U], k => anteil(k(U), 2 / 3)]);
    const hand = f => k => { const z = zerlege(k(H), A.d2); return f(z.schwung, z.drall); };
    h.push(['unterarm1_' + s, U, p[U], hand((sw, dr) => anteil(dr, 0.45))], ['unterarm2_' + s, U, p[U], hand((sw, dr) => anteil(dr, 0.9))],
      ['handgelenk_' + s, U, p[H], hand((sw, dr) => anteil(sw, 0.5).multiply(dr))]);
    const B = 'becken', T = 'oberschenkel_' + s, W = 'unterschenkel_' + s;
    h.push(['huefte1_' + s, B, p[T], k => anteil(k(T), 1 / 3)], ['huefte2_' + s, B, p[T], k => anteil(k(T), 2 / 3)],
      ['knie1_' + s, T, p[W], k => anteil(k(W), 1 / 3)], ['knie2_' + s, T, p[W], k => anteil(k(W), 2 / 3)]);
  }
  return h;
}

// ------------------------------------------------------------------ Gewichte
// Eine Gewichtsfunktion schreibt in das wiederverwendete Array G [[Knochen, Gewicht], …].
// Kette mit Übergängen: jeder Übergang i hat einen Anteil F_i (0 → 1) „jenseits davon“. Gewicht von Glied i = F_i − F_{i+1}.
export function gewichter(rig) {
  const p = rig.p;
  const ebene = (q, n) => { const m = n.clone().normalize(), d = m.dot(q); return pt => m.x * pt.x + m.y * pt.y + m.z * pt.z - d; };
  const ab = (a, b) => p[b].clone().sub(p[a]).normalize();
  // --- Rumpf: becken → rumpf → brust → hals → kopf
  const eTaille = ebene(p.rumpf, new V(0, 1, 0)), eBrust = ebene(p.brust, new V(0, 1, 0));
  // Halsebenen fallen nach vorn ab (Kinn und Kehle tiefer als der Nacken)
  const eHals = ebene(p.hals.clone().add(new V(0, 0.002, 0)), new V(0, 0.94, 0.30));
  const kinn = new V(0, p.kopf.y - 0.047, p.kopf.z + 0.03);
  const eKopf = ebene(kinn, new V(0, 0.88, 0.46));
  const schl = {};
  for (const s of SEITEN) { const sg = s === 'l' ? 1 : -1, o = p['oberarm_' + s]; schl[s] = pt => weich(0.045, Math.abs(o.x) * 0.86, sg * pt.x) * weich(o.y - 0.15, o.y - 0.02, pt.y); }
  function rumpf(G, pt, rest, ohneKopf = false) {
    const f1 = weich(-0.075, 0.075, eTaille(pt)), f2 = f1 * weich(-0.09, 0.09, eBrust(pt)), f3 = f2 * weich(-0.028, 0.032, eHals(pt));
    const f4 = ohneKopf ? 0 : f3 * weich(-0.040, 0.014, eKopf(pt));
    G.push(['becken', (1 - f1) * rest], ['rumpf', (f1 - f2) * rest], ['hals', (f3 - f4) * rest], ['kopf', f4 * rest]);
    const b = (f2 - f3) * rest, sl = schl.l(pt), sr = schl.r(pt);
    G.push(['brust', b * (1 - sl - sr)]);
    if (sl > 0) G.push(['schluessel_l', b * sl]); if (sr > 0) G.push(['schluessel_r', b * sr]);
  }
  // --- Arm
  const arm = {};
  for (const s of SEITEN) {
    const sg = s === 'l' ? 1 : -1, A = rig.arm[s], o = p['oberarm_' + s], u = p['unterarm_' + s], h = p['hand_' + s];
    const eS = ebene(o, new V(sg * 0.997, -0.073, 0)), eE = ebene(u, A.d1.clone().add(A.d2)), eH = ebene(h, A.d2);
    const lO = pt => ((pt.x - o.x) * A.d1.x + (pt.y - o.y) * A.d1.y + (pt.z - o.z) * A.d1.z) / A.l1;
    const lU = pt => ((pt.x - u.x) * A.d2.x + (pt.y - u.y) * A.d2.y + (pt.z - u.z) * A.d2.z) / A.l2;
    const st = (t, k) => klemme(t * 3 - k);
    // Schulteranteil 0…1 (Mitte an der Achselebene; oben breiter als in der Achsel)
    // unterhalb der Achsel wandert die Grenze nach außen, damit Flanke und Hüfte nie am Arm hängen
    // weite > 1: breiterer Übergang für Überwürfe, die weiter vom Gelenk entfernt liegen (sonst stülpen sie sich vorn an der Schulter um)
    const achsel = A.l1 < 0.22 ? [0.018, 0.044, 0.40, 0.080] : [0.036, 0.026, 0.55, 0.135];   // Zwerg: Oberarm liegt dicht am breiten Brustkorb, Übergang in der Achsel schmaler
    const schulter = (pt, weite = 1) => { const b = (achsel[0] + achsel[1] * weich(o.y - 0.12, o.y + 0.02, pt.y)) * weite; return weich(-b, b, eS(pt) - achsel[2] * Math.max(0, o.y - achsel[3] - pt.y)); };
    arm[s] = { schulter,
      kette(G, pt, rest, tS, weit) {
        const a1 = st(tS, 0), a2 = st(tS, 1), a3 = st(tS, 2);
        G.push(['schulter1_' + s, (a1 - a2) * rest], ['schulter2_' + s, (a2 - a3) * rest]);
        if (weit === 'schulter') { G.push(['oberarm0_' + s, a3 * rest]); return; }
        const r = a3 * rest, d = klemme((lO(pt) - 0.34) / 0.40) * 2, f1 = klemme(d), f2 = klemme(d - 1);
        const tE = weich(-0.058, 0.058, eE(pt)), e1 = f2 * st(tE, 0), e2 = f2 * st(tE, 1), e3 = f2 * st(tE, 2);
        G.push(['oberarm0_' + s, (1 - f1) * r], ['oberarm1_' + s, (f1 - f2) * r], ['oberarm_' + s, (f2 - e1) * r], ['ellbogen1_' + s, (e1 - e2) * r], ['ellbogen2_' + s, (e2 - e3) * r]);
        unterarm(G, pt, e3 * r);
      } };
    function unterarm(G, pt, r) {
      if (r <= 0) return;
      const t = klemme((lU(pt) - 0.30) / 0.55) * 2, f1 = klemme(t), f2 = klemme(t - 1);
      const tH = weich(-0.020, 0.024, eH(pt)) * 2, h1 = f2 * klemme(tH), h2 = f2 * klemme(tH - 1);
      G.push(['unterarm_' + s, (1 - f1) * r], ['unterarm1_' + s, (f1 - f2) * r], ['unterarm2_' + s, (f2 - h1) * r], ['handgelenk_' + s, (h1 - h2) * r]);
      if (h2 > 0) hand(G, pt, h2 * r);
    }
    // Finger: nächster Finger, Übergänge an den drei Gelenken
    const fg = rig.finger[s] ? [...FINGER.map(f => ['finger_' + f, 0.0075]), ['daumen', 0.009]].map(([n, b]) => {
      const q = [1, 2, 3, 4].map(i => p[`${n}${i}_${s}`]); return { n, b, q, d: [0, 1, 2].map(i => q[i + 1].clone().sub(q[i]).normalize()) };
    }) : [];
    const _t = new V();
    function hand(G, pt, r) {
      let best = null, bd = 1e9;
      if (!hand.griff) for (const f of fg) for (let i = 0; i < 3; i++) {
        const a = f.q[i], l = a.distanceTo(f.q[i + 1]); _t.copy(pt).sub(a); const t = klemme(_t.dot(f.d[i]), 0, l); _t.addScaledVector(f.d[i], -t);
        const e = _t.lengthSq(); if (e < bd) { bd = e; best = f; }
      }
      if (!best) { G.push(['hand_' + s, r]); return; }
      const g = i => { const d = i ? best.d[i].clone().add(best.d[i - 1]).normalize() : best.d[0]; _t.copy(pt).sub(best.q[i]); return weich(-best.b, best.b, _t.dot(d) - (i ? 0 : 0.002)); };
      const g1 = g(0), g2 = g1 * g(1), g3 = g2 * g(2);
      G.push(['hand_' + s, (1 - g1) * r], [`${best.n}1_${s}`, (g1 - g2) * r], [`${best.n}2_${s}`, (g2 - g3) * r], [`${best.n}3_${s}`, g3 * r]);
    }
    arm[s].unterarm = unterarm; arm[s].hand = hand;
  }
  // --- Bein
  const bein = {};
  for (const s of SEITEN) {
    const sg = s === 'l' ? 1 : -1, o = p['oberschenkel_' + s], k = p['unterschenkel_' + s], f = p['fuss_' + s], z = p['zehen_' + s];
    const eO = ebene(o, new V(sg * 0.60, -0.80, 0)), eK = ebene(k, ab('oberschenkel_' + s, 'unterschenkel_' + s).add(ab('unterschenkel_' + s, 'fuss_' + s)));
    const eF = ebene(f.clone().add(new V(0, 0.020, 0)), new V(0, -1, 0.12)), eZ = ebene(z, new V(0, 0, 1));
    const st = (t, i) => klemme(t * 3 - i), kurz = p.rumpf.y - o.y < 0.145;   // Zwerg: kurze Hüfte, der Übergang muss vor der Naht zum Rumpf enden
    bein[s] = {
      huefte: pt => weich(-0.075, 0.075, eO(pt)) * weich(-0.03, 0.05, sg * pt.x) * (kurz ? 1 - weich(p.rumpf.y - 0.050, p.rumpf.y - 0.008, pt.y) : 1),
      kette(G, pt, rest, tO, weit) {
        const a1 = st(tO, 0), a2 = st(tO, 1), a3 = st(tO, 2);
        G.push(['huefte1_' + s, (a1 - a2) * rest], ['huefte2_' + s, (a2 - a3) * rest]);
        if (weit === 'huefte') { G.push(['oberschenkel_' + s, a3 * rest]); return; }
        const tK = weich(-0.060, 0.060, eK(pt)), r = a3 * rest, k1 = st(tK, 0), k2 = st(tK, 1), k3 = st(tK, 2);
        const f1 = k3 * weich(-0.028, 0.028, eF(pt)), f2 = f1 * weich(-0.016, 0.016, eZ(pt));
        G.push(['oberschenkel_' + s, (1 - k1) * r], ['knie1_' + s, (k1 - k2) * r], ['knie2_' + s, (k2 - k3) * r], ['unterschenkel_' + s, (k3 - f1) * r], ['fuss_' + s, (f1 - f2) * r], ['zehen_' + s, f2 * r]);
      } };
  }
  // --- Schöße: laufen mit beiden Oberschenkeln mit, in der Mitte gemischt
  const yH = p.oberschenkel_l.y;
  function rock(G, pt) {
    const m = weich(-0.075, 0.075, pt.x), w = Math.max(weich(yH + 0.070, yH - 0.055, pt.y), bein.l.huefte(pt), bein.r.huefte(pt)); // nie weniger als die Haut darunter
    rumpf(G, pt, 1 - klemme(w * 3), true);
    bein.l.kette(G, pt, m, w, 'huefte'); bein.r.kette(G, pt, 1 - m, w, 'huefte');
  }
  // --- ganze Figur je nach erlaubter Kette
  return function gewichte(kette, pt, G = []) {
    G.length = 0;
    const [art, s] = kette;
    if (art === 'rumpf') rumpf(G, pt, 1);
    else if (art === 'oberkoerper' || art === 'cape') {
      const weite = art === 'cape' ? 2.5 : 1, l = arm.l.schulter(pt, weite), r = arm.r.schulter(pt, weite);
      rumpf(G, pt, 1 - klemme(l * 3) - klemme(r * 3), art === 'cape');
      arm.l.kette(G, pt, 1, l, 'schulter'); arm.r.kette(G, pt, 1, r, 'schulter');
    } else if (art === 'becken') {
      const l = bein.l.huefte(pt), r = bein.r.huefte(pt);
      const a = klemme(l * 3), b = klemme(r * 3), n = a + b > 1 ? 1 / (a + b) : 1;
      rumpf(G, pt, 1 - (a + b) * n, true); bein.l.kette(G, pt, n, l); bein.r.kette(G, pt, n, r);
    } else if (art === 'arm') { const t = arm[s].schulter(pt); rumpf(G, pt, 1 - klemme(t * 3), true); arm[s].kette(G, pt, 1, t, 'ganz'); }
    else if (art === 'unterarm') arm[s].unterarm(G, pt, 1);
    else if (art === 'hand') { arm[s].hand.griff = kette[2] === 'griff'; arm[s].unterarm(G, pt, 1); arm[s].hand.griff = false; }
    else if (art === 'bein') { const t = bein[s].huefte(pt); rumpf(G, pt, 1 - klemme(t * 3), true); bein[s].kette(G, pt, 1, t, 'ganz'); }
    else if (art === 'rock') rock(G, pt);
    else if (art === 'starr') G.push([s, 1]);
    else throw new Error('Unbekannte Gelenkkette: ' + art);
    return G;
  };
}

// ------------------------------------------------------------------ Mund (nur Figuren mit Kieferknochen und Mundwinkeln)
// Anteil des Kieferknochens für die Außenhaut von kopf, kiefer und hals. Die Trennlinie kommt aus dem Netz: gemeinsame Randkanten von
// kopf und kiefer. Zwischen den Mundwinkeln ist sie offen (Oberlippe Kopf, Unterlippe Kiefer), überall sonst haben beide Seiten am Rand
// denselben Wert und die Haut dehnt sich. Rückgabe: { haut, hoehle }, je (punkt, istKiefer) → 0…1, oder null (Kiefer bleibt starr)
// Breite des Übergangs in Metern; die Unterlippe folgt schon 1 cm neben dem Mundwinkel ganz dem Kiefer, sonst reißen die Hauer aus der Lippe
const MUND = { wange: 0.032, kehle: 0.036, oberlippe: 0.013, unterlippe: 0.010, rand: 0.5 };
function kieferFeld(rig, alle) {
  const J = rig.p.kiefer, W = rig.p.mundwinkel_l; if (!J || !W || !alle.kopf || !alle.kiefer) return null;
  const haut = n => alle[n].filter(x => !/^mund/.test(x.mat.name || '')), gitter = new Map(), orte = [], v = new V(), zelle = x => Math.floor(x * 500);
  // gleiche Stelle (bis 0,1 mm) → gleiche Nummer, unabhängig davon, in welchem Teil der Punkt steckt
  const nummer = (P, i, neu) => {
    v.fromBufferAttribute(P, i); const a = zelle(v.x), b = zelle(v.y), c = zelle(v.z);
    for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) for (let z = c - 1; z <= c + 1; z++) for (const n of gitter.get(x + ',' + y + ',' + z) || []) if (orte[n].distanceToSquared(v) < 1e-8) return n;
    if (!neu) return -1; const k = a + ',' + b + ',' + c, n = orte.push(v.clone()) - 1; if (gitter.has(k)) gitter.get(k).push(n); else gitter.set(k, [n]); return n;
  };
  const kantenVon = (teil, neu) => {                                         // Kanten als "kleine,große" Nummer
    const K = new Set(), pk = new Set();
    for (const { geo } of haut(teil)) {
      const P = geo.attributes.position, nr = Int32Array.from({ length: P.count }, (_, i) => nummer(P, i, neu)), ix = geo.index ? geo.index.array : nr.map((_, i) => i);
      for (const n of nr) if (n >= 0) pk.add(n);
      for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = nr[ix[t + e]], b = nr[ix[t + (e + 1) % 3]]; if (a >= 0 && b >= 0 && a !== b) K.add(Math.min(a, b) + ',' + Math.max(a, b)); }
    }
    return { K, pk };
  };
  const kiefer = kantenVon('kiefer', true), kopf = kantenVon('kopf', false);
  const winkel = p => Math.atan2(p.y - J.y, p.z - J.z) / Math.PI * 180, M = rig.p.mund || W, xm = Math.abs(W.x), aM = winkel(M), rM = Math.hypot(M.y - J.y, M.z - J.z), zu = [];
  const amMund = p => Math.abs(winkel(p) - aM) < 15 && Math.hypot(p.y - J.y, p.z - J.z) > 0.6 * rM, imSpalt = p => Math.abs(p.x) < xm && amMund(p);
  for (const e of kiefer.K) {
    if (!kopf.K.has(e)) continue; const [a, b] = e.split(',').map(n => orte[n]), ia = imSpalt(a), ib = imSpalt(b); if (ia && ib) continue;
    if (!ia && !ib) { zu.push([a, b]); continue; }
    const [i, o] = ia ? [a, b] : [b, a]; zu.push([i.clone().lerp(o, (xm - Math.abs(i.x)) / (Math.abs(o.x) - Math.abs(i.x) || 1)), o]);   // Kante über den Mundwinkel: dort abschneiden
  }
  for (const n of kiefer.pk) if (kopf.pk.has(n) && !imSpalt(orte[n]) && zu.length) zu.push([orte[n], orte[n]]);   // gemeinsame Einzelpunkte
  if (zu.length < 8) return null;                                           // keine gemeinsame Grenze gefunden
  const weite = Math.max(MUND.wange, MUND.kehle), B = new THREE.Box3(); for (const [a, b] of zu) { B.expandByPoint(a); B.expandByPoint(b); } B.expandByScalar(weite);
  const ab = new V(), ap = new V(), aK = aM - 30;
  const aussen = (p, istKiefer) => {
    if (!B.containsPoint(p)) return istKiefer ? 1 : 0;
    let d = 1; for (const [a, b] of zu) { ab.subVectors(b, a); ap.subVectors(p, a); const t = klemme(ap.dot(ab) / (ab.lengthSq() || 1)); d = Math.min(d, ap.addScaledVector(ab, -t).lengthSq()); }
    d = Math.sqrt(d); const w = winkel(p), vorn = weich(aK - 8, aK + 14, w);   // 1 = Höhe des Mundes, 0 = Kehle
    const lippe = vorn * weich(xm + 0.003, xm - 0.007, Math.abs(p.x)), breite = (MUND.kehle + (MUND.wange - MUND.kehle) * vorn) * (1 - lippe) + (istKiefer ? MUND.unterlippe : MUND.oberlippe) * lippe;
    const rand = MUND.rand, x = Math.min(1, d / breite), f = Math.sin(x * Math.PI / 2) * (1 - lippe) + Math.sqrt(x * (2 - x)) * lippe;
    return istKiefer ? rand + (1 - rand) * f : rand * (1 - f);
  };
  // Mundhöhle (kopf_mund, kiefer_mund): am Lippenrand wie die Haut, dahinter folgen die Seitenränder beider Schalen gut zur Hälfte (sie überlappen etwas).
  // So bleiben sie neben dem Mundwinkel zusammen, sonst sähe man beim Öffnen zwischen Höhle und Wange ins Freie.
  const hoehle = (p, istKiefer) => {
    const g = aussen(p, istKiefer), ab_ = Math.abs(winkel(p) - aM) / 180 * Math.PI * Math.hypot(p.y - J.y, p.z - J.z);
    const s = 0.62 * weich(0.008, 0.020, Math.abs(p.x)) * weich(0, 0.0015, W.z - p.z) * (1 - Math.sin(Math.min(1, ab_ / 0.014) * Math.PI / 2));
    return istKiefer ? Math.min(g, 1 - s) : Math.max(g, s);
  };
  return { haut: aussen, hoehle };
}

// ------------------------------------------------------------------ Fellkragen und Brustriemen (Ork): folgen der Haut darunter
// Diese Teile liegen bis 3 cm über der Haut. An ihrer eigenen Lage berechnet, fielen die Gewichte anders aus als an der Haut, und sie
// sänken beim Bewegen ein. Deshalb gilt für jeden Punkt die nächste Hautstelle (Rumpf, Hals, Oberarme), im Dreieck gemittelt wie die Haut selbst.
const AUF_HAUT = /^rumpf_(fell|brustriemen)(_|$)/, HAUT_DARUNTER = /^(rumpf|hals|oberarm_[lr])$/;
const BUESCHEL = 0.060, SPIEL = 0.06;                                        // Büschel bis 6 cm Länge laufen möglichst als Ganzes (Strähnen verzerren nicht), jeder
                                                                             // Punkt weicht aber höchstens um SPIEL (Summe der Gewichte) von seiner Hautstelle ab, sonst sänke er ein
// gewichtAn(Teil, Punkt) → [[Knochen, Gewicht], …]; index: Knochenname → Nummer
function hautFolge(alle, namen, gewichtAn, index) {
  const B = Object.keys(index).length, knochenName = Object.keys(index).sort((a, b) => index[a] - index[b]), Z = 0.02, R = 8;
  const raum = new THREE.Box3(), v = new V(); for (const n of namen) if (AUF_HAUT.test(n)) for (const { geo } of alle[n]) { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) raum.expandByPoint(v.fromBufferAttribute(P, i)); }
  raum.expandByScalar(0.06);
  const u = [raum.min.x, raum.min.y, raum.min.z], N = [raum.max.x, raum.max.y, raum.max.z].map((x, k) => Math.floor((x - u[k]) / Z) + 1), zelle = (x, k) => Math.floor((x - u[k]) / Z);
  // --- Hautdreiecke in der Nähe: Ecken (9 Zahlen je Dreieck), Nummern der Eckgewichte, Raster
  const ecken = [], nr = [], raster = new Map(), quelle = [], werte = [];
  for (const name of Object.keys(alle)) if (HAUT_DARUNTER.test(name)) for (const { geo } of alle[name]) {
    const P = geo.attributes.position, p = P.array, ix = geo.index ? geo.index.array : null, los = quelle.length; quelle.length += P.count; for (let i = 0; i < P.count; i++) quelle[los + i] = [name, P, i];
    for (let t = 0; t < (ix ? ix.length : P.count); t += 3) {
      const e = [0, 1, 2].map(k => ix ? ix[t + k] : t + k); if (e[0] === e[1] || e[1] === e[2] || e[2] === e[0]) continue;
      const lo = [0, 0, 0], hi = [0, 0, 0]; let da = true;
      for (let k = 0; k < 3; k++) { const x = p[e[0] * 3 + k], y = p[e[1] * 3 + k], z = p[e[2] * 3 + k]; lo[k] = Math.max(0, zelle(Math.min(x, y, z), k)); hi[k] = Math.min(N[k] - 1, zelle(Math.max(x, y, z), k)); if (lo[k] > hi[k]) da = false; }
      if (!da) continue;
      const d = nr.length / 3; for (const i of e) { ecken.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nr.push(los + i); }
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const s = (x * N[1] + y) * N[2] + z, l = raster.get(s); if (l) l.push(d); else raster.set(s, [d]); }
    }
  }
  if (!nr.length) return null;
  const E = new Float64Array(ecken), anzahl = nr.length / 3, K = new Float64Array(anzahl * 4), gesehen = new Int32Array(anzahl); let runde = 0;
  for (let d = 0; d < anzahl; d++) {                                         // Umkugel je Dreieck für den schnellen Vorabtest
    const o = d * 9, k = d * 4; for (let a = 0; a < 3; a++) K[k + a] = (E[o + a] + E[o + 3 + a] + E[o + 6 + a]) / 3;
    for (let e = 0; e < 9; e += 3) K[k + 3] = Math.max(K[k + 3], Math.hypot(E[o + e] - K[k], E[o + e + 1] - K[k + 1], E[o + e + 2] - K[k + 2]));
  }
  // Gewichte einer Hautecke: genau die vier stärksten Knochen, die auch das Hautnetz behält
  const wert = q => {
    if (werte[q]) return werte[q];
    const [name, P, i] = quelle[q], w = new Float64Array(B); for (const [n, x] of gewichtAn(name, v.fromBufferAttribute(P, i))) if (x > 1e-4) w[index[n]] += x;
    const l = []; for (let k = 0; k < B; k++) if (w[k] > 0) l.push(k); l.sort((a, b) => w[b] - w[a]); l.length = Math.min(4, l.length); let s = 0; for (const k of l) s += w[k];
    return werte[q] = l.map(k => [k, w[k] / s]);
  };
  // --- nächste Hautstelle: Nummer des Dreiecks (−1 = keine in der Nähe), Anteile seiner Ecken in A. Alles in einer Funktion mit
  // örtlichen Zahlen, das läuft beim ersten Laden rund doppelt so schnell. Schranke zu Beginn: Ecken des vorigen Ergebnisses.
  const A = new Float64Array(3); let vor = -1, seitlich = 0;                 // seitlich: wie weit die Hautstelle neben statt unter dem Punkt liegt
  const suche = (x, y, z) => {
    runde++; let best = -1, bd = 1e9, b1 = 0, b2 = 0;
    if (vor >= 0) for (let e = vor * 9; e < vor * 9 + 9; e += 3) bd = Math.min(bd, ((x - E[e]) ** 2 + (y - E[e + 1]) ** 2 + (z - E[e + 2]) ** 2) * 1.0001);
    let bw = Math.sqrt(bd); const cx = zelle(x, 0), cy = zelle(y, 1), cz = zelle(z, 2), N1 = N[1], N2 = N[2];
    for (let r = 0; r <= R && (r < 2 || bw > (r - 1) * Z); r++) for (let i = Math.max(0, cx - r); i <= cx + r && i < N[0]; i++) {
      const dx = Math.max(0, u[0] + i * Z - x, x - u[0] - (i + 1) * Z); if (dx > bw) continue;
      for (let j = Math.max(0, cy - r); j <= cy + r && j < N1; j++) {
        const dy = Math.max(0, u[1] + j * Z - y, y - u[1] - (j + 1) * Z); if (dx * dx + dy * dy > bd) continue; const schritt = r === 0 || i === cx - r || i === cx + r || j === cy - r || j === cy + r ? 1 : 2 * r;
        for (let k = cz - r; k <= cz + r; k += schritt) {
          if (k < 0 || k >= N2) continue; const dz = Math.max(0, u[2] + k * Z - z, z - u[2] - (k + 1) * Z); if (dx * dx + dy * dy + dz * dz > bd) continue;
          const l = raster.get((i * N1 + j) * N2 + k); if (l === undefined) continue;
          for (let n = 0; n < l.length; n++) {
            const d = l[n]; if (gesehen[d] === runde) continue; gesehen[d] = runde;
            const c = d * 4, qx = x - K[c], qy = y - K[c + 1], qz = z - K[c + 2], nah = bw + K[c + 3]; if (qx * qx + qy * qy + qz * qz > nah * nah) continue;
            const o = d * 9, px = x - E[o], py = y - E[o + 1], pz = z - E[o + 2], ux = E[o + 3] - E[o], uy = E[o + 4] - E[o + 1], uz = E[o + 5] - E[o + 2], wx = E[o + 6] - E[o], wy = E[o + 7] - E[o + 1], wz = E[o + 8] - E[o + 2];
            const uu = ux * ux + uy * uy + uz * uz, uw = ux * wx + uy * wy + uz * wz, ww = wx * wx + wy * wy + wz * wz, pu = px * ux + py * uy + pz * uz, pw = px * wx + py * wy + pz * wz, D = uu * ww - uw * uw;
            let f = -1, g = -1; if (D > 1e-18) { f = (ww * pu - uw * pw) / D; g = (uu * pw - uw * pu) / D; }
            if (f < 0 || g < 0 || f + g > 1) {                               // außerhalb: nächste der drei Kanten (Abstand² ohne den gemeinsamen Teil p·p)
              const s = uu > 0 ? klemme(pu / uu) : 0, t = ww > 0 ? klemme(pw / ww) : 0, q = uu - 2 * uw + ww, m = q > 0 ? klemme((uu - uw - pu + pw) / q) : 0;
              const e1 = s * (s * uu - 2 * pu), e2 = t * (t * ww - 2 * pw), e3 = (1 - m) * (1 - m) * uu + 2 * m * (1 - m) * uw + m * m * ww - 2 * (1 - m) * pu - 2 * m * pw;
              if (e1 <= e2 && e1 <= e3) { f = s; g = 0; } else if (e2 <= e3) { f = 0; g = t; } else { f = 1 - m; g = m; }
            }
            const ex = px - f * ux - g * wx, ey = py - f * uy - g * wy, ez = pz - f * uz - g * wz, e = ex * ex + ey * ey + ez * ez;
            if (e < bd) { bd = e; bw = Math.sqrt(e); best = d; b1 = f; b2 = g; }
          }
        }
      }
    }
    A[0] = 1 - b1 - b2; A[1] = b1; A[2] = b2; if (best < 0) return best; vor = best;
    const o = best * 9, ux = E[o + 3] - E[o], uy = E[o + 4] - E[o + 1], uz = E[o + 5] - E[o + 2], wx = E[o + 6] - E[o], wy = E[o + 7] - E[o + 1], wz = E[o + 8] - E[o + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const h = ((x - E[o]) * nx + (y - E[o + 1]) * ny + (z - E[o + 2]) * nz) ** 2 / (nx * nx + ny * ny + nz * nz || 1); seitlich = Math.sqrt(Math.max(0, bd - h)); return best;
  };
  // --- Gewichte aller Punkte einer Geometrie; kurze Stücke (Büschel) gleichen sich ihrem Mittelwert an
  return (geo, name) => {
    const P = geo.attributes.position, n = P.count, p = P.array, ix = geo.index ? geo.index.array : null, orte = new Map(), ort = new Int32Array(n), erster = [], q = x => Math.round(x * 2e4) + 65536;
    for (let i = 0; i < n; i++) { const s = (q(p[i * 3]) * 131072 + q(p[i * 3 + 1])) * 131072 + q(p[i * 3 + 2]); let o = orte.get(s); if (o === undefined) { orte.set(s, o = erster.length); erster.push(i); } ort[i] = o; }
    const M = erster.length, vater = Int32Array.from({ length: M }, (_, i) => i), kopf = i => { while (vater[i] !== i) i = vater[i] = vater[vater[i]]; return i; };
    for (let t = 0; t < (ix ? ix.length : n); t += 3) { const a = kopf(ort[ix ? ix[t] : t]); vater[kopf(ort[ix ? ix[t + 1] : t + 1])] = a; vater[kopf(ort[ix ? ix[t + 2] : t + 2])] = kopf(a); }
    const W = new Float64Array(M * B), ok = new Uint8Array(M), stuecke = new Map(), m = new Float64Array(B);
    for (let o = 0; o < M; o++) {
      const i = erster[o] * 3, k = kopf(o), d = suche(p[i], p[i + 1], p[i + 2]); let s = stuecke.get(k); if (!s) stuecke.set(k, s = { l: [], box: new THREE.Box3() }); s.l.push(o); s.box.expandByPoint(v.set(p[i], p[i + 1], p[i + 2]));
      if (d < 0) continue; ok[o] = 1;
      // Leichte Fassungen haben unter dem Fell keine Haut mehr: dort gilt die Kette des Teils an der eigenen Lage, dazwischen ein weicher Übergang
      const frei = weich(0.004, 0.014, seitlich);
      if (frei < 1) for (let e = 0; e < 3; e++) if (A[e] > 1e-4) for (const [b, w] of wert(nr[d * 3 + e])) W[o * B + b] += w * A[e] * (1 - frei);
      if (frei > 0) for (const [k, w] of gewichtAn(name, v.set(p[i], p[i + 1], p[i + 2]))) W[o * B + index[k]] += w * frei;
    }
    for (const { l, box } of stuecke.values()) {
      if (box.getSize(v).length() >= BUESCHEL || !l.every(o => ok[o])) continue;
      m.fill(0); for (const o of l) for (let b = 0; b < B; b++) m[b] += W[o * B + b] / l.length;
      for (const o of l) { let ab = 0; for (let b = 0; b < B; b++) ab += Math.abs(m[b] - W[o * B + b]); const f = Math.min(1, SPIEL / (ab || 1)); for (let b = 0; b < B; b++) W[o * B + b] += (m[b] - W[o * B + b]) * f; }
    }
    const jeOrt = Array.from({ length: M }, (_, o) => { if (!ok[o]) return null; const g = []; for (let b = 0; b < B; b++) if (W[o * B + b] > 1e-4) g.push([knochenName[b], W[o * B + b]]); return g; });
    return Array.from(ort, o => jeOrt[o]);                                    // null = keine Haut in der Nähe, dann gilt die übliche Kette
  };
}

// ------------------------------------------------------------------ Teilname → Gelenkkette
// Rückgabe: [Kette, Seite, Zusatz] · { block:Kette } (ganzes Teil bekommt das Gewicht seines Aufhängepunkts) · null (weglassen)
export function ketteFuer(name) {
  const s = /_(l|r)(_|$)/.exec(name)?.[1];
  if (/^kopf_augen/.test(name)) return ['augen'];
  if (/^kopf_helm_busch/.test(name)) return ['busch'];
  if (/^kopf_/.test(name)) return ['starr', 'kopf'];
  if (/^kiefer/.test(name)) return ['starr', 'kiefer'];
  if (/^kopf$/.test(name)) return ['rumpf'];
  if (/^rumpf_(koecher|schild)(_inschrift)?$/.test(name)) return ['starr', 'brust'];
  if (/^rumpf_spitzhacke(_|$)/.test(name)) return ['starr', 'brust'];
  if (/^rumpf_gugel_zipfel/.test(name)) return ['zipfel'];
  if (/^rumpf_umhang(_saum)?$/.test(name)) return ['umhang'];
  if (/^rumpf_umhang_fell/.test(name)) return ['cape'];                      // Fellkragen des Zwergs: wie der Schulterteil des Umhangs
  if (/^rumpf_koechergurt/.test(name)) return ['gurt'];
  if (/^becken_lendenschurz_(unten|vorn)(_flicken|_stiche)?$/.test(name)) return ['becken'];   // Ork: folgt den Beinen wie die Haut, sonst sticht der Oberschenkel beim Laufen durch
  if (/^rumpf_wappenrock|^becken_(wams|gambeson|kette|schurz|lendenschurz|guertel_(ende|loecher|zunge))/.test(name)) return ['rock'];
  if (/^becken_(tasche|bolzentasche|beutel|anhaenger)/.test(name)) return { block: ['rock'] };
  if (/^becken_/.test(name)) return ['rumpf'];
  if (/^becken$/.test(name)) return ['becken'];
  if (/^rumpf_gugel(_saum)?$/.test(name)) return ['cape'];
  if (/^(rumpf|hals)/.test(name)) return ['oberkoerper'];
  if (/^oberarm_._schulter/.test(name)) return ['schulterstueck', s];
  if (/^oberarm_/.test(name)) return ['arm', s];
  if (/^unterarm_/.test(name)) return ['arm', s];
  if (/^hand_._panzerhandschuh/.test(name)) return ['starr', 'unterarm2_' + s];
  if (/^hand_._griff/.test(name)) return ['hand', s, 'griff'];
  if (/^hand_/.test(name)) return ['hand', s];
  if (/^(oberschenkel|unterschenkel|fuss)_/.test(name)) return ['bein', s];
  if (/^armbrust_buegel_[lr]/.test(name)) return ['buegel', s];
  if (/^armbrust_(nuss|abzug)/.test(name)) return ['starr', /nuss/.test(name) ? 'armbrust_nuss' : 'armbrust_abzug'];
  if (/^armbrust(_|$)/.test(name)) return ['starr', 'armbrust'];
  if (/^bart_(mitte|l|r)(_|$)/.test(name)) return ['bart', /^bart_(mitte|l|r)/.exec(name)[1]];
  if (/^bogen(_inschrift)?$/.test(name)) return ['starr', 'bogen'];
  if (/^bogen_(oben|unten)/.test(name)) return ['wurfarm', /oben/.test(name) ? 'oben' : 'unten'];
  if (/^pfeil/.test(name)) return ['starr', 'pfeil'];
  if (/^schwert/.test(name)) return ['starr', 'hand_r'];
  return null;                                                              // unbekannter Name
}
// Haut, die vollständig unter Kleidung liegt, wird weggelassen (spart Dreiecke, nichts kann durchstechen).
const DECKT = {
  becken: /^becken_(wams|gambeson|kette_vorn)$/, rumpf: /^rumpf_(wams|gambeson|aketon)$/,
  oberarm: /_aermel$/, unterarm: /_aermel$/, oberschenkel: /_hose$/, unterschenkel: /_(hose|stiefel)$/, fuss: /_(schuh|stiefel)$/, hand: /_handschuh$/,
};
function verdeckt(name, alle) {
  const m = /^([a-z]+)(?:_(l|r))?(_griff)?(_naegel)?$/.exec(name); if (!m || !DECKT[m[1]]) return false;
  const vor = m[1] + (m[2] ? '_' + m[2] : '') + (m[3] || '');
  return alle.some(n => n.startsWith(vor + '_') && DECKT[m[1]].test(n) && !(m[1] === 'hand' && !m[3] && /_griff/.test(n)));
}

// Unterkleidung, die unter einem Überwurf liegt, wird dort leicht eingezogen, damit sie beim Bewegen nicht durchsticht.
const EINZUG = [
  { wenn: 'rumpf_gugel', teile: /^(rumpf_wams|oberarm_._aermel)$/, tiefe: 0.011, y: [1.17, 1.27] },
  { wenn: 'rumpf_umhang', teile: /^oberarm_._(schulter|kette)$/, tiefe: 0.011, y: [1.34, 1.40] },
  { wenn: 'rumpf_umhang', teile: /^(rumpf_gambeson|rumpf_aketon|hals_gambeson|hals_aketon|oberarm_._aermel|oberarm_._aermel_naehte)$/, tiefe: 0.017, y: [1.33, 1.40], x: [0.065, 0.105] },
];
// Die Höhen gelten für den Menschen (Schultergelenk 1,445 m); bei anderen Figuren wandern sie mit deren Schultergelenk mit.
const SCHULTER = 1.445, hoeheFuer = (rig, y) => { const o = rig.p.oberarm_l.y; return Math.abs(o - SCHULTER) < 1e-6 || rig.p.kiefer ? y : o + y - SCHULTER; };
// Umhang über Schulterstücken: rund um das Schultergelenk etwas weiter
const WEITE = { wenn: 'oberarm_l_schulter', teile: /^rumpf_umhang(_saum)?$/, um: 0.010 };
// Doppellagiger Stoff (Umhang, Gugel): halbe Stoffstärke = halber Abstand zur gegenüberliegenden Lage (Median aus Stichproben).
// Gewichte werden an der Mittelfläche berechnet, damit Innen- und Außenlage gleich laufen und sich in Falten nicht durchdringen.
function halbeStaerke(geos) {
  const l = []; for (const g of geos) { const P = g.attributes.position.array, N = g.attributes.normal.array, n = P.length / 3, st = Math.max(1, Math.floor(n / 80));
    for (let a = 0; a < n; a += st) { let b = 1; for (let i = 0; i < n; i++) { if (N[a * 3] * N[i * 3] + N[a * 3 + 1] * N[i * 3 + 1] + N[a * 3 + 2] * N[i * 3 + 2] > -0.8) continue; const d = Math.hypot(P[a * 3] - P[i * 3], P[a * 3 + 1] - P[i * 3 + 1], P[a * 3 + 2] - P[i * 3 + 2]); if (d < b) b = d; } if (b < 0.03) l.push(b); } }
  l.sort((a, b) => a - b); return l.length ? l[l.length >> 1] / 2 : 0;
}
// ------------------------------------------------------------------ Oberflächen
// Klassen: haut (weicher Schimmer), auge (klarer Lack), stoff, stoff2 (beidseitig: Umhang, Haar, Federn), fest (Leder, Holz, Metall)
function klasse(m, name) {
  const n = m.name.toLowerCase();
  if (/auge|iris|pupill/.test(n)) return 'auge';
  if (/^(haut|lippe|nagel|naegel|mund|nasen)/.test(n)) return 'haut';
  if (/haar|bart|braue|feder|umhang|wappen(?!_)|borte/.test(n) && !/federkiel/.test(n)) return 'stoff2';
  if (/gugel|wams|hose|gambeson|aketon|leinen|wolle|stoff|filz|gamasche|naht|kordel/.test(n)) return 'stoff';
  return 'fest';
}
// Leuchtende Teile (nur Runen des Zwergs und Grubenlampe): eigene Punktwerte rgb = Leuchtfarbe, a = Anteil des Pulsierens
const LEUCHTET = /_runen(_|$)|^kopf_lampe/;
export const LEUCHTEN = { staerke: 1.5, zeit: null };                       // zeit: feste Zeit in Sekunden für Prüfbilder, sonst läuft die Uhr
function stoffe(leuchtet = false) {
  const punktwerte = m => {                       // Metall und Rauheit je Punkt
    m.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec2 pbr; varying vec2 vPbr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPbr = pbr;');
      sh.fragmentShader = 'varying vec2 vPbr;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vPbr.y;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vPbr.x;');
    };
    m.customProgramCacheKey = () => 'grenzwacht-pbr';
    return m;
  };
  const grund = { vertexColors: true, metalness: 1, roughness: 1 };
  const P = (o) => punktwerte(new THREE.MeshPhysicalMaterial({ ...grund, ...o }));
  const c = (r, g, b) => new THREE.Color(r, g, b);
  return {
    haut: P({ sheen: 0.4, sheenRoughness: 0.6, sheenColor: c(1, 0.75, 0.65), clearcoat: 0.06, clearcoatRoughness: 0.5 }),
    auge: P({ clearcoat: 1, clearcoatRoughness: 0.03 }),
    stoff: P({ sheen: 0.25, sheenRoughness: 0.8, sheenColor: c(0.5, 0.48, 0.44) }),
    stoff2: P({ sheen: 0.25, sheenRoughness: 0.8, sheenColor: c(0.5, 0.45, 0.42), side: THREE.DoubleSide }),
    fest: leuchtet ? glutwerte(punktwerte(new THREE.MeshStandardMaterial({ ...grund, emissive: c(1, 1, 1) }))) : punktwerte(new THREE.MeshStandardMaterial(grund)),
  };
}
// Leuchten je Punkt im gemeinsamen Material „fest“: kein zusätzlicher Zeichenaufruf, jede Figur pulsiert für sich
function glutwerte(m) {
  const pbr = m.onBeforeCompile, uhr = { value: 0 }, kraft = { value: LEUCHTEN.staerke };
  m.onBeforeCompile = (sh, r) => {
    pbr(sh, r); sh.uniforms.uUhr = uhr; sh.uniforms.uKraft = kraft;
    sh.vertexShader = 'attribute vec4 glut; varying vec3 vGlut; uniform float uUhr;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 float gPhase = uUhr + modelMatrix[3].x * 1.7 + modelMatrix[3].z * 2.3; vGlut = glut.rgb * (1.0 + glut.a * (0.20 * sin(gPhase * 1.9 + position.y * 6.0) + 0.06 * sin(gPhase * 5.3)));`);
    sh.fragmentShader = 'varying vec3 vGlut; uniform float uKraft;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlut * uKraft;');
  };
  m.customProgramCacheKey = () => 'grenzwacht-pbr-glut';
  m.onBeforeRender = () => { uhr.value = LEUCHTEN.zeit ?? performance.now() / 1000 % 3600; kraft.value = LEUCHTEN.staerke; };
  return m;
}

// Normalen deckungsgleicher Randpunkte mitteln (nur ähnlich gerichtete), damit Schnittkanten unsichtbar bleiben
function naehteGlaetten(geos, grenze = 0.6) {
  const tab = new Map(), q = x => Math.round(x * 2e4);
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const k = q(p.getX(i)) + ',' + q(p.getY(i)) + ',' + q(p.getZ(i)); const l = tab.get(k); if (l) l.push([n, i]); else tab.set(k, [[n, i]]); }
  }
  const neu = [];
  for (const l of tab.values()) if (l.length > 1) for (const [n, i] of l) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i); let a = 0, b = 0, c = 0;
    for (const [m, j] of l) { const u = m.getX(j), w = m.getY(j), t = m.getZ(j); if (x * u + y * w + z * t > grenze) { a += u; b += w; c += t; } }
    const s = Math.hypot(a, b, c) || 1; neu.push([n, i, a / s, b / s, c / s]);
  }
  for (const [n, i, a, b, c] of neu) n.setXYZ(i, a, b, c);
}

// ------------------------------------------------------------------ Bausatz laden (einmal je Aussehen)
// Abstand Nocke–Armende je Bogen (Rille liegt etwas vor der Spitze)
const NOCKE = { langbogen: 0.043, recurve: 0.014 };
export async function ladeBausatz({ basis = './', koerper, gelenke, teile = [], waffe = null, alleTeile = false }) {
  const url = f => new URL(f, new URL(basis, location.href)).href;
  const [gel, ...glbs] = await Promise.all([fetch(url(gelenke)).then(r => { if (!r.ok) throw new Error('gelenke.json fehlt'); return r.json(); }),
    ...[koerper, ...teile, waffe].map(f => f ? ladeGlb(url(f)) : null)]);
  const rig = rigAus(gel), G = gewichter(rig), info = { teile: [], weg: [], dreiecke: 0 };
  const waffeGlb = waffe ? glbs[glbs.length - 1] : null, alle = {};
  // Normalen werden unten geglättet: eigene Kopie, denn ladeGlb gibt bei jedem Laden dieselbe Geometrie zurück (sonst würde mehrfach geglättet)
  const eigen = ({ geo, mat }) => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, n === 'normal' ? a.clone() : a); g.setIndex(geo.index); return { geo: g, mat }; };
  for (const g of glbs) if (g) for (const [n, l] of Object.entries(g.teile)) alle[n] = l.map(eigen);
  let namen = Object.keys(alle);
  // linke Hand: mit Waffe die Griffhand, sonst die offene; Schwerthand (Ork) entsprechend
  const weg = n => {
    for (const s of SEITEN) {
      const griff = namen.includes(`hand_${s}_griff`) && !!waffeGlb;
      if (new RegExp(`^hand_${s}_griff`).test(n)) return !griff;
      if (griff && new RegExp(`^hand_${s}(_naegel|_handschuh)?$`).test(n)) return true;
    }
    return false;
  };
  const da = namen.filter(n => !weg(n));
  namen = da.filter(n => alleTeile || !verdeckt(n, da));
  info.weg = Object.keys(alle).filter(n => !namen.includes(n));
  // Fremde Teilnamen fallen sofort auf: Ein halb fertiger Bau (z. B. Körper noch in einem Stück) stünde sonst starr neben der Kleidung.
  const fremd = Object.keys(alle).filter(n => !ketteFuer(n));
  if (fremd.length) throw new Error('Unbekannte Modellteile (Modell gerade im Bau?): ' + fremd.join(', '));
  for (const n of namen) for (const { geo } of alle[n]) if (!geo.attributes.normal) geo.computeVertexNormals();
  for (const g of glbs) if (g && g !== waffeGlb) naehteGlaetten(Object.keys(g.teile).filter(n => namen.includes(n) && !/^kopf_|naehte|nieten|kette/.test(n)).flatMap(n => alle[n].map(x => x.geo)), g === glbs[0] ? 0.6 : 0.2);

  // --- Knochenliste: Haupt-, Hilfs-, Zusatzknochen
  const knochen = [], index = {};
  const neu = (name, eltern, pos) => { index[name] = knochen.length; knochen.push({ name, eltern, pos: pos.clone() }); };
  for (const n of Object.keys(rig.eltern)) neu(n, rig.eltern[n], rig.p[n]);
  const hilfe = hilfsknochen(rig);
  for (const [n, e, pos] of hilfe) neu(n, e, pos);

  const punkte = (n, filter) => { const a = []; for (const { geo, mat } of alle[n] || []) { if (filter && !filter(mat)) continue; const p = geo.attributes.position, ix = geo.index; const m = ix ? new Set(ix.array) : null; for (const i of m || Array(p.count).keys()) a.push(new V().fromBufferAttribute(p, i)); } return a; };
  const box = a => new THREE.Box3().setFromPoints(a);

  // --- Bogen: eigene Achsen aus der Geometrie (Griffmitte, Hochachse, Schussrichtung), Wurfarme mit je 5 Biegestellen
  let bogen = null;
  if (alle.bogen && alle.bogen_oben && alle.bogen_unten) {
    const g = box(punkte('bogen')).getCenter(new V()), o = punkte('bogen_oben'), u = punkte('bogen_unten');
    const spitzeO = o.reduce((a, b) => b.y > a.y ? b : a), spitzeU = u.reduce((a, b) => b.y < a.y ? b : a);
    const hoch = spitzeO.clone().sub(spitzeU).normalize(), quer = new V(1, 0, 0), vorn = new V().crossVectors(quer, hoch).normalize();
    const lok = q => { const d = q.clone().sub(g); return { h: d.dot(hoch), v: d.dot(vorn), x: d.dot(quer) }; };
    const L = [lok(spitzeO), lok(spitzeU)], recurve = Math.max(...punkte('bogen_oben').map(q => lok(q).h)) < 0.8;
    const br = punkte('bogen_oben', m => /sehnenbruecke/.test(m.name));
    const kante = recurve ? NOCKE.recurve : NOCKE.langbogen;
    // Querschnittmitte kurz vor dem Armende = Sehnenrille
    const rille = (pts, vz) => { const l = pts.map(lok), H = Math.max(...l.map(q => q.h * vz)) - kante, r = l.filter(q => Math.abs(q.h * vz - H) < 0.006); const f = r.map(q => q.v); return { h: H, v: (Math.min(...f) + Math.max(...f)) / 2 }; };
    const nO = rille(o, 1), nU = rille(u, -1), n = { h: (nO.h + nU.h) / 2, v: (nO.v + nU.v) / 2 };
    const b = br.length ? br.map(lok) : null;
    const bruecke = b ? { h: b.reduce((s, q) => s + q.h, 0) / b.length, v: Math.min(...b.map(q => q.v)) } : null;
    const stufen = recurve ? [0.10, 0.18, 0.26, 0.34, 0.42] : [0.12, 0.26, 0.40, 0.54, 0.68];
    // Mittellinie des Wurfarms (für die Lage der Biegestellen)
    const mitte = h => { const r = o.map(lok).filter(q => Math.abs(q.h - h) < 0.03).map(q => q.v); return r.length ? (Math.min(...r) + Math.max(...r)) / 2 : 0; };
    bogen = { g, hoch, vorn, quer, nocke: n, bruecke, recurve, stufen: stufen.map(h => ({ h, v: mitte(h) })), auflage: { x: 0.019, h: 0.063 }, sehnenlaenge: 0 };
    neu('bogen', 'hand_l', g);
    for (const [t, vz] of [['oben', 1], ['unten', -1]]) bogen.stufen.forEach((st, i) => neu(`bogen_${t}${i + 1}`, i ? `bogen_${t}${i}` : 'bogen', g.clone().addScaledVector(hoch, st.h * vz).addScaledVector(vorn, st.v)));
    bogen.sehnenlaenge = 2 * sehnenHaelfte(bogen, 0, null).laenge;
  }
  const hatPfeil = !!alle.pfeil, pfeilLaenge = hatPfeil ? box(punkte('pfeil')).max.z : 0.8; if (hatPfeil) neu('pfeil', null, new V());
  // --- Armbrust: eigenes Koordinatensystem wie der Bolzen, Ursprung = Nuss, +Z Schussrichtung, +Y oben. Der Clip gibt Ort und Drehung vor.
  const armbrust = alle.armbrust ? ARMBRUST : null; rig.armbrust = armbrust;
  if (armbrust) {
    neu('armbrust', null, new V()); neu('armbrust_nuss', 'armbrust', new V(...armbrust.nuss)); neu('armbrust_abzug', 'armbrust', new V(...armbrust.abzug));
    for (const s of SEITEN) armbrust.stufen.forEach((x, i) => neu(`buegel_${s}${i + 1}`, i ? `buegel_${s}${i}` : 'armbrust', new V(s === 'l' ? x : -x, armbrust.mitte.y, buegelZ(armbrust, x))));
  }
  if (alle.becken_bolzentasche) {                                            // Bolzentasche: Mitte der Öffnung, Achse nach oben, oberstes Ende der Bolzen
    const e = punkte('becken_bolzentasche'), bb = box(e), H = bb.max.y - bb.min.y, oben = box(e.filter(q => q.y > bb.max.y - 0.05)).getCenter(new V()), unten = box(e.filter(q => q.y < bb.min.y + 0.05)).getCenter(new V());
    rig.tasche = { oben, achse: oben.clone().sub(unten).normalize(), hoehe: H };
  }
  // Angaben für die Clips: Bogenmaße, Köcher (Nocke eines Pfeils und Achse nach oben, Ruhepose)
  rig.bogen = bogen; rig.pfeilLaenge = pfeilLaenge;
  if (alle.rumpf_koecher) {
    const e = punkte('rumpf_koecher'), bb = box(e), oben = box(e.filter(q => q.y > bb.max.y - 0.05)).getCenter(new V()), unten = box(e.filter(q => q.y < bb.min.y + 0.04)).getCenter(new V());
    rig.koecher = { nocke: oben.clone(), achse: oben.clone().sub(unten).normalize() };
  }
  // --- Nachschwingende Ketten
  const federn = {};
  if (alle.kopf_helm_busch) {
    const b = punkte('kopf_helm_busch'), bb = box(b), q = i => { const z = bb.max.z - (bb.max.z - bb.min.z) * i, r = b.filter(k => Math.abs(k.z - z) < 0.012); return box(r).getCenter(new V()); };
    federn.busch = { z0: bb.max.z, z1: bb.min.z }; const a = [0.12, 0.42, 0.7].map(q);
    a.forEach((pos, i) => neu('busch' + (i + 1), i ? 'busch' + i : 'kopf', pos)); federn.busch.punkte = [...a, q(0.97)];
  }
  if (alle.rumpf_gugel_zipfel) {
    const b = punkte('rumpf_gugel_zipfel'), bb = box(b), H = bb.max.y - bb.min.y, q = i => { const y = bb.max.y - H * i, r = b.filter(k => Math.abs(k.y - y) < 0.02); return box(r).getCenter(new V()); };
    const a = [0.14, 0.42, 0.7].map(q); a.forEach((pos, i) => neu('zipfel' + (i + 1), i ? 'zipfel' + i : 'brust', pos));
    federn.zipfel = { punkte: [...a, q(0.98)] };
  }
  // Hängender Bart: je Strang (Mitte, links, rechts) eine Kette entlang seiner Mittellinie; oben ist er fest am Kinn
  for (const s of BART.straenge) if (alle['bart_' + s]) {
    const b = punkte('bart_' + s), bb = box(b), H = bb.max.y - bb.min.y, q = t => { const y = bb.max.y - H * t, r = b.filter(k => Math.abs(k.y - y) < 0.012 + H * 0.02), c = box(r.length ? r : b).getCenter(new V()); c.y = y; return c; };
    const a = BART.stellen.map(q); a.slice(0, -1).forEach((pos, i) => neu(`bart_${s}${i + 1}`, i ? `bart_${s}${i}` : 'kopf', pos));
    // Halbmesser der Stränge an jeder Stelle (Breite und Dicke), für die Berührung mit Brust und Armbrust
    const mass = BART.stellen.map((t, i) => { const r = b.filter(k => Math.abs(k.y - a[i].y) < 0.015), m = box(r.length ? r : b).getSize(new V()); return [m.x / 2, m.z / 2]; });
    (federn.bart ||= {})[s] = { punkte: a, mass };
    (rig.bart ||= {})[s] = { oben: a[0], unten: a[a.length - 1], vorn: y => { let i = 0; while (i < a.length - 2 && y < a[i + 1].y) i++; const u = klemme((a[i].y - y) / (a[i].y - a[i + 1].y)); return a[i].z + mass[i][1] + (a[i + 1].z + mass[i + 1][1] - a[i].z - mass[i][1]) * u; } };   // vorn(y): Vorderseite des Strangs, für die Hand am Bart
  }
  if (alle.rumpf_umhang) {
    const b = punkte('rumpf_umhang'), bb = box(b), oben = rig.p.brust.y + 0.03, unten = bb.min.y, R = 5, S = 5;
    // Gitter: S Spalten × R Reihen auf der Rückseite; jede Spalte ist eine Knochenkette am Brustkorb
    const hinten = b.filter(k => k.z < 0.02), sp = [];
    for (let j = 0; j < S; j++) {
      const kette = [];
      for (let i = 0; i <= R; i++) {
        const y = oben + (unten - oben) * i / R, r = hinten.filter(k => Math.abs(k.y - y) < 0.03), rb = box(r), x = rb.min.x + 0.02 + (rb.max.x - rb.min.x - 0.04) * j / (S - 1);
        const n = r.reduce((a, k) => Math.abs(k.x - x) < Math.abs(a.x - x) ? k : a), nah = r.filter(k => Math.abs(k.x - n.x) < 0.02);
        kette.push(new V(x, y, nah.reduce((a, k) => a + k.z, 0) / nah.length));
      }
      for (let i = 0; i < R; i++) neu(`umhang_${j}_${i}`, i ? `umhang_${j}_${i - 1}` : 'brust', kette[i]);
      sp.push(kette);
    }
    federn.umhang = { spalten: sp, R, S, oben, unten };
  }

  // --- Sonderketten
  const lerpKette = (GL, liste, t) => { t = klemme(t, 0, liste.length - 1); const i = Math.min(liste.length - 2, Math.floor(t)), f = t - i; GL.push([liste[i], 1 - f], [liste[i + 1], f]); };
  const mitUmhang = !!alle.rumpf_umhang;
  const sonder = {
    // Schulterstück: unter einem Umhang bekommt es dessen Gewichte (Geschübe geben nach, nichts sticht durch), sonst starr
    schulterstueck: (pt, GL, s) => mitUmhang ? G(['cape'], pt, GL) : [['schulter2_' + s, 1]],
    // Köchergurt: hinten fest am Rücken (hält den Köcher), vorn mit Brust und Schulter
    gesicht: (pt, GL, teil) => { const w = /_mund$/.test(teil) ? mund.hoehle(pt, teil === 'kiefer_mund') : mund.haut(pt, teil === 'kiefer'), r = w > 0 ? [['kiefer', w]] : []; if (w < 1) for (const [n, x] of G([teil === 'hals' ? 'oberkoerper' : 'rumpf'], pt, GL)) r.push([n, x * (1 - w)]); return r; },
    gurt: (pt, GL) => { const f = weich(-0.03, 0.05, pt.z), r = G([alle.rumpf_gugel ? 'cape' : 'oberkoerper'], pt, GL).map(([n, w]) => [n, w * f]); for (const [n, w] of G(['rumpf'], pt, GL)) r.push([n, w * (1 - f)]); return r; },
    augen: pt => [['auge_' + (pt.x > 0 ? 'l' : 'r'), 1]],
    busch: pt => { const f = federn.busch, t = (f.z0 - pt.z) / (f.z0 - f.z1), r = []; lerpKette(r, ['kopf', 'busch1', 'busch2', 'busch3'], klemme((t - 0.02) / 0.28) + klemme((t - 0.3) / 0.27) + klemme((t - 0.57) / 0.27)); return r; },
    zipfel: pt => { const q = federn.zipfel.punkte, r = [], a = q[0].y, l = q[0].y - q[3].y, t = (a - pt.y) / l; lerpKette(r, ['brust', 'zipfel1', 'zipfel2', 'zipfel3'], klemme((t + 0.12) / 0.2) + klemme((t - 0.22) / 0.24) + klemme((t - 0.55) / 0.24)); return r; },
    umhang: (pt, GL) => {
      const f = federn.umhang, t = (f.oben + 0.06 - pt.y) / 0.12, frei = weich(0, 1, t) * weich(0.055, 0.0, pt.z);
      const r = []; if (frei < 1) for (const [k, w] of G(['cape'], pt, GL)) r.push([k, w * (1 - frei)]);
      if (frei > 0) {
        const y = klemme((f.oben - pt.y) / (f.oben - f.unten) * f.R - 0.5, 0, f.R - 1), i = Math.min(f.R - 2, Math.floor(y)), fy = weich(0, 1, y - i) * 0.5 + (y - i) * 0.5;
        const xa = f.spalten[0][Math.min(f.R, Math.round(y))].x, xb = f.spalten[f.S - 1][Math.min(f.R, Math.round(y))].x;
        const x = klemme((pt.x - xa) / (xb - xa), 0, 1) * (f.S - 1), j = Math.min(f.S - 2, Math.floor(x)), fx = x - j;
        r.push([`umhang_${j}_${i}`, (1 - fx) * (1 - fy) * frei], [`umhang_${j + 1}_${i}`, fx * (1 - fy) * frei], [`umhang_${j}_${i + 1}`, (1 - fx) * fy * frei], [`umhang_${j + 1}_${i + 1}`, fx * fy * frei]);
      }
      return r;
    },
    buegel: (pt, GL, s) => { const x = Math.abs(pt.x), r = []; let t = 0; for (const h of armbrust.stufen) t += klemme((x - h) / 0.05 + 0.5); lerpKette(r, ['armbrust', ...armbrust.stufen.map((_, i) => `buegel_${s}${i + 1}`)], t); return r; },
    bart: (pt, GL, s) => {
      const a = federn.bart[s]?.punkte || federn.bart[BART.straenge.find(k => federn.bart[k])].punkte, n = a.length - 1, r = []; let t = 0;
      for (let i = 0; i < n; i++) { const w = (a[i].y - a[i + 1].y) * 0.5; t += klemme((a[i].y - pt.y) / (2 * w) + (i ? 0.5 : 0.35)); }
      lerpKette(r, ['kopf', ...a.slice(1).map((_, i) => `bart_${s}${i + 1}`)], t); return r;
    },
    wurfarm: (pt, GL, seite) => {
      const d = pt.clone().sub(bogen.g), h = d.dot(bogen.hoch) * (seite === 'oben' ? 1 : -1), st = bogen.stufen, r = [];
      let t = 0; for (const s of st) t += klemme((h - s.h) / 0.10 + 0.5);
      lerpKette(r, ['bogen', ...st.map((_, i) => `bogen_${seite}${i + 1}`)], t); return r;
    },
  };

  // --- Netze je Oberflächenklasse sammeln
  // bereiche: Teilname → Punktbereiche [von, bis) im Netz seiner Oberflächenklasse
  const mund = kieferFeld(rig, alle); info.mund = !!mund;
  const ketteVon = name => mund && /^(kopf|kiefer|hals|kopf_mund|kiefer_mund)$/.test(name) ? ['gesicht', name] : ketteFuer(name), rechne = (k, pt, GL) => sonder[k[0]] ? sonder[k[0]](pt, GL, k[1]) : G(k, pt, GL);
  const folge = namen.some(n => AUF_HAUT.test(n)) ? hautFolge(alle, namen, (n, q) => rechne(ketteVon(n), q, GL), index) : null;
  // Der Riemen läuft durch die Ringe am Schild (starr an der Brust): dort bleibt er fest, ein Stück daneben folgt er wieder der Haut
  const ringe = []; if (folge && alle.rumpf_schild && alle.rumpf_brustriemen) {
    const l = new Map(), z = 0.006, k = (a, b, c) => ((a + 512) * 1024 + b + 512) * 1024 + c + 512, f = x => Math.floor(x / z); for (const q of punkte('rumpf_brustriemen')) { const s = k(f(q.x), f(q.y), f(q.z)); if (l.has(s)) l.get(s).push(q); else l.set(s, [q]); }
    for (const q of punkte('rumpf_schild')) { let nah = false; for (let a = -1; a < 2 && !nah; a++) for (let b = -1; b < 2 && !nah; b++) for (let c = -1; c < 2 && !nah; c++) nah = !!l.get(k(f(q.x) + a, f(q.y) + b, f(q.z) + c))?.some(x => x.distanceToSquared(q) < z * z); if (nah) ringe.push(q); }
  }
  const amRing = q => { let d = 1; for (const r of ringe) d = Math.min(d, r.distanceTo(q)); return weich(0.045, 0.012, d); };
  const leuchtet = namen.some(n => LEUCHTET.test(n)), eimer = {}, bereiche = {}, ab = new V(), pt = new V(), GL = [], acht = new Float64Array(knochen.length);
  for (const name of namen) {
    let k = ketteVon(name), fest = null;
    if (k && k.block) { const b = box(punkte(name)), c = b.getCenter(new V()); c.y = b.max.y; const haupt = /^becken_(tasche|bolzentasche|anhaenger_axt)(?=_|$)/.exec(name)?.[0], grund = haupt && alle[haupt] ? box(punkte(haupt)) : b; grund.getCenter(c); c.y = grund.max.y - 0.03; fest = G(k.block, c, []).map(x => [...x]); }
    const ein = EINZUG.filter(z => alle[z.wenn] && z.teile.test(name)).map(z => ({ ...z, y: z.y.map(y => hoeheFuer(rig, y)) })), weite = !!alle[WEITE.wenn] && WEITE.teile.test(name), von = Object.fromEntries(Object.entries(eimer).map(([c, e]) => [c, e.n]));
    const halb = /^rumpf_(umhang|gugel)$/.test(name) ? halbeStaerke(alle[name].map(x => x.geo)) : 0; if (halb) info.stoffstaerke = +(halb * 2000).toFixed(1);
    for (const { geo, mat } of alle[name]) {
      const glut = leuchtet && LEUCHTET.test(name) && Math.max(...(mat.leuchten || [0])) > 0 ? [...mat.leuchten, /^kopf_lampe/.test(name) ? 0.25 : 1] : null;
      const kl = glut ? 'fest' : klasse(mat, name), e = eimer[kl] ||= { pos: [], nor: [], far: [], pbr: [], ski: [], skw: [], ix: [], n: 0 };
      if (leuchtet && kl === 'fest') e.glut ||= [];
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const wieHaut = folge && AUF_HAUT.test(name) ? folge(geo, name) : null;
      if (wieHaut && ringe.length && /^rumpf_brustriemen/.test(name)) for (let i = 0; i < wieHaut.length; i++) { const f = amRing(pt.fromBufferAttribute(geo.attributes.position, i)); if (f > 0 && wieHaut[i]) wieHaut[i] = [['brust', f], ...wieHaut[i].map(([n, w]) => [n, w * (1 - f)])]; }
      const P = geo.attributes.position, N = geo.attributes.normal, C = geo.attributes.color, ix = geo.index ? geo.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), neuIx = new Int32Array(P.count).fill(-1);
      for (let a = 0; a < ix.length; a++) {
        const i = ix[a];
        if (neuIx[i] < 0) {
          neuIx[i] = e.n++;
          pt.fromBufferAttribute(P, i); let px = pt.x, py = pt.y, pz = pt.z;
          if (halb) pt.set(px - N.getX(i) * halb, py - N.getY(i) * halb, pz - N.getZ(i) * halb);
          for (const z of ein) { const d = z.tiefe * weich(z.y[0], z.y[1], pt.y) * (z.x ? weich(z.x[0], z.x[1], Math.abs(pt.x)) : 1); px -= N.getX(i) * d; py -= N.getY(i) * d; pz -= N.getZ(i) * d; }
          if (weite) { const o = rig.p[pt.x > 0 ? 'oberarm_l' : 'oberarm_r'], d = rig.arm[pt.x > 0 ? 'l' : 'r'].d1; ab.subVectors(pt, o); ab.addScaledVector(d, -Math.max(0, ab.dot(d))); const w = WEITE.um * weich(0.09, 0.15, Math.abs(pt.x)) * weich(0.20, 0.13, ab.length()); ab.normalize(); px += ab.x * w; py += ab.y * w; pz += ab.z * w; }
          e.pos.push(px, py, pz); e.nor.push(N.getX(i), N.getY(i), N.getZ(i));
          if (C) e.far.push(mat.farbe[0] * C.getX(i), mat.farbe[1] * C.getY(i), mat.farbe[2] * C.getZ(i)); else e.far.push(mat.farbe[0], mat.farbe[1], mat.farbe[2]);
          e.pbr.push(mat.metall, mat.rauheit); if (e.glut) { if (glut) e.glut.push(...glut); else e.glut.push(0, 0, 0, 0); }
          const g = fest || wieHaut?.[i] || rechne(k, pt, GL);
          // gleiche Knochen zusammenzählen, vier stärkste behalten
          const da = []; for (const [n, w] of g) if (w > 1e-4) { const b = index[n]; if (b == null) throw new Error('Knochen fehlt: ' + n); if (!acht[b]) da.push(b); acht[b] += w; }
          da.sort((a, b) => acht[b] - acht[a]); let s = 0; for (let j = 0; j < 4; j++) s += j < da.length ? acht[da[j]] : 0;
          for (let j = 0; j < 4; j++) { e.ski.push(j < da.length ? da[j] : 0); e.skw.push(j < da.length ? acht[da[j]] / s : 0); }
          for (const b of da) acht[b] = 0;
        }
        e.ix.push(neuIx[i]);
      }
    }
    bereiche[name] = Object.entries(eimer).filter(([c, e]) => e.n > (von[c] || 0)).map(([c, e]) => ({ klasse: c, von: von[c] || 0, bis: e.n }));
    info.teile.push(name);
  }
  const netze = [];
  for (const [kl, e] of Object.entries(eimer)) {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(e.pos, 3)); g.setAttribute('normal', f(e.nor, 3)); g.setAttribute('color', f(e.far, 3));
    g.setAttribute('pbr', f(e.pbr, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(e.ski), 4)); g.setAttribute('skinWeight', f(e.skw, 4));
    if (e.glut) g.setAttribute('glut', f(e.glut, 4));
    g.setIndex(new THREE.BufferAttribute(e.n > 65535 ? new Uint32Array(e.ix) : new Uint16Array(e.ix), 1));
    g.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 2.2);
    netze.push({ klasse: kl, geo: g }); info.dreiecke += e.ix.length / 3;
  }
  // Sohlenhöhe: so weit wird die Figur angehoben, damit Schuhe auf dem Boden stehen
  let sohle = 0; for (const n of namen) if (/^fuss_/.test(n)) sohle = Math.min(sohle, box(punkte(n)).min.y);
  return { rig, knochen, index, hilfe, netze, stoffe: stoffe(leuchtet), bogen, armbrust, federn, hatPfeil, pfeilLaenge, sohle, bereiche, info };
}

// ------------------------------------------------------------------ Bogenbiegung (ebene Rechnung im Bogenrahmen)
// Rahmen: h entlang der Bogenachse, v = Schussrichtung. β = Gesamtwinkel eines Wurfarms.
function armPunkt(b, beta, q) {
  let h = q.h, w = q.v; const n = b.stufen.length, c = Math.cos(beta / n), t = Math.sin(beta / n);
  for (let i = n - 1; i >= 0; i--) if (q.h > b.stufen[i].h) { const s = b.stufen[i], dh = h - s.h, dv = w - s.v; h = s.h + dh * c + dv * t; w = s.v - dh * t + dv * c; }
  return { h, v: w };
}
// halbe Sehne vom Nockpunkt N = {h, v} (null = gerade Sehne) zur Nocke; vz = +1 oberer, −1 unterer Arm
function sehnenHaelfte(b, beta, N, vz = 1) {
  const K = armPunkt(b, beta, b.nocke), B = b.bruecke && armPunkt(b, beta, b.bruecke);
  const M = N ? { h: N.h * vz, v: N.v } : { h: 0, v: B ? B.v : K.v };
  // Sehnenbrücke: greift, solange die gerade Linie M–K dort vor der Brücke (näher am Bogen) läge
  if (B) { const t = (B.h - M.h) / (K.h - M.h), linie = M.v + (K.v - M.v) * t; if (linie > B.v - 1e-5) return { laenge: Math.hypot(B.h - M.h, B.v - M.v) + Math.hypot(K.h - B.h, K.v - B.v), K, B, M }; }
  return { laenge: Math.hypot(K.h - M.h, K.v - M.v), K, B: null, M };
}

// ------------------------------------------------------------------ Armbrust
// Maße in Metern (alle drei Stufen gleich). Bügel: Kreisbogen um z = mitte.z − radius, ab |x| = stufen[0] biegt er sich an fünf Stellen.
// Die Sehne ist ein Seil fester Länge zwischen den Kerben; je weiter sie zurückliegt, desto stärker biegt sich der Bügel.
export const ARMBRUST = {
  nuss: [0, -0.014, 0.004], nussWeg: 80, abzug: [0, -0.030, -0.030], abzugWeg: 7, mitte: { y: -0.026, z: 0.255 }, radius: 0.453, kerbe: { x: 0.290, z: 0.150 },
  stufen: [0.045, 0.095, 0.145, 0.195, 0.245], ruhe: 0.150, sehne: 0.290, dicke: 0.003, nussBreite: 0.009,
  ablage: { p: new V(-0.62, 0.362, 0.10), q: new Q().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2) },   // ohne Vorgabe steht die Waffe senkrecht neben der Figur
};
const buegelZ = (A, x) => A.mitte.z - A.radius + Math.sqrt(A.radius * A.radius - x * x);
function kerbeBei(A, beta) {                                                // linke Kerbe (x, z) bei Gesamtwinkel beta
  let x = A.kerbe.x, z = A.kerbe.z; const n = A.stufen.length, c = Math.cos(beta / n), s = Math.sin(beta / n);
  for (let i = n - 1; i >= 0; i--) { const u = A.stufen[i], w = buegelZ(A, u), dx = x - u, dz = z - w; x = u + dx * c + dz * s; z = w - dx * s + dz * c; }
  return { x, z };
}
// Biegung, bei der die Sehne genau von Kerbe zu Kerbe reicht. Sie läuft über zwei Punkte (±breite, z), zwischen ihnen gerade.
function biegungFuer(A, z, breite) {
  let lo = 0, hi = 1.2; const frei = A.sehne - breite;
  for (let i = 0; i < 24; i++) { const b = (lo + hi) / 2, k = kerbeBei(A, b); if (Math.hypot(k.x - breite, k.z - z) > frei) lo = b; else hi = b; }
  return hi < 1e-5 ? 0 : hi;
}

// ------------------------------------------------------------------ Figur
export function neueFigur(satz, { schatten = true } = {}) { return new Figur(satz, schatten); }
class Figur {
  constructor(satz, schatten) {
    this.satz = satz; this.rig = satz.rig; this.objekt = new THREE.Group(); this.innen = new THREE.Group(); this.objekt.add(this.innen);
    this.innen.position.y = -satz.sohle;
    this.k = {}; const liste = [];
    for (const { name, eltern, pos } of satz.knochen) {
      const b = new THREE.Bone(); b.name = name; this.k[name] = b; liste.push(b);
      const e = eltern && satz.knochen[satz.index[eltern]];
      b.position.copy(pos); if (e) b.position.sub(e.pos);
      (e ? this.k[eltern] : this.innen).add(b);
    }
    this.skelett = new THREE.Skeleton(liste, satz.knochen.map(k => new THREE.Matrix4().makeTranslation(-k.pos.x, -k.pos.y, -k.pos.z)));
    this.netze = satz.netze.map(({ klasse, geo }) => {
      const m = new THREE.SkinnedMesh(geo, satz.stoffe[klasse]); m.name = klasse; m.frustumCulled = true;
      m.castShadow = m.receiveShadow = schatten; m.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 2.2);
      m.bind(this.skelett, new THREE.Matrix4()); this.innen.add(m); return m;
    });
    this.haupt = Object.keys(satz.rig.eltern);
    this.wurzelRuhe = satz.rig.p.becken.clone();
    this.pfeilModus = null;
    if (satz.bogen || satz.armbrust) this.sehne = this._sehneBauen();
    this.ruhe();
  }
  ruhe() { for (const { name } of this.satz.knochen) this.k[name].quaternion.identity(); this.k.becken.position.copy(this.wurzelRuhe); this._hilfe(); this.bogenRuhe(); }
  // pose: { wurzel:[x,y,z], knochen:{name:Quaternion}, bogenDreh?:Grad, pfeil?:'sehne'|'hand'|null, sehne?:'hand'|null }
  // Armbrust: pose.armbrust = { p, q (Figurraum, Ursprung Nuss), sehne: z der Sehnenmitte (0 = gespannt, 0,15 = Ruhe), breite: halber gerader Teil der Sehne,
  //   nuss: 0 hält … 1 gelöst, abzug: 0 … 1 gedrückt } und pose.pfeil = 'rille' | 'hand' (dann pfeilP, pfeilQ im Figurraum) | null
  anwenden(pose) {
    const w = pose.wurzel; this.k.becken.position.set(this.wurzelRuhe.x + w[0], this.wurzelRuhe.y + w[1], this.wurzelRuhe.z + w[2]);
    for (const n of this.haupt) { const q = pose.knochen[n]; if (q) this.k[n].quaternion.copy(q); else this.k[n].quaternion.identity(); }
    this._hilfe();
    if (this.k.bogen) this.k.bogen.quaternion.setFromAxisAngle(this.satz.bogen.hoch, (pose.bogenDreh || 0) * Math.PI / 180);
    this.innen.updateWorldMatrix(true, false); this.k.becken.updateMatrixWorld(true);
    this._requisiten(pose);
  }
  _hilfe() { const hol = n => this.k[n].quaternion; for (const [n, , , f] of this.satz.hilfe) this.k[n].quaternion.copy(f(hol)); }
  // Punkt der Ruhepose am Knochen → Figurraum (innen)
  punkt(name, ruhe, ziel = new V()) {
    const b = this.k[name]; ziel.copy(ruhe).sub(this.satz.knochen[this.satz.index[name]].pos).applyMatrix4(b.matrixWorld);
    return this.innen.worldToLocal(ziel);
  }
  // Stelle in der rechten Hand, an der die Sehne in den gekrümmten Fingern liegt (Figurraum)
  haken(s = 'r', ziel = new V()) {
    const F = this.rig.finger[s], p = this.rig.p; if (!F) return this.punkt('hand_' + s, p['hand_' + s], ziel);
    const a = this.punkt(`finger_zeige3_${s}`, hakenRuhe(this.rig, s, 'zeige')), b = this.punkt(`finger_mittel3_${s}`, hakenRuhe(this.rig, s, 'mittel'));
    return ziel.copy(a).add(b).multiplyScalar(0.5);
  }
  bogenRuhe() { if (this.satz.armbrust) { this.innen.updateWorldMatrix(true, true); this._armbrustStellen({}); return; } if (this.sehne) { this.innen.updateWorldMatrix(true, true); this._bogenBiegen(null, 0); this.pfeilZeigen(false); } }
  pfeilZeigen(an) { if (this.k.pfeil) { this.k.pfeil.scale.setScalar(an ? 1 : 1e-4); if (!an) this.k.pfeil.position.set(0, 0.5, 0); } }
  _armbrustStellen(pose) {
    const A = this.satz.armbrust, a = pose.armbrust || A.ablage, k = this.k, w = k.armbrust, z = a.sehne ?? A.ruhe, breite = Math.max(A.nussBreite, a.breite || 0), n = A.stufen.length;
    w.position.copy(a.p); w.quaternion.copy(a.q);
    const beta = this.biegung = biegungFuer(A, Math.min(z, A.ruhe), breite);
    for (let i = 1; i <= n; i++) { k['buegel_l' + i].quaternion.setFromAxisAngle(OBEN, beta / n); k['buegel_r' + i].quaternion.setFromAxisAngle(OBEN, -beta / n); }
    k.armbrust_nuss.quaternion.setFromAxisAngle(QUER, (a.nuss || 0) * A.nussWeg * Math.PI / 180); k.armbrust_abzug.quaternion.setFromAxisAngle(QUER, (a.abzug || 0) * A.abzugWeg * Math.PI / 180);
    w.updateMatrixWorld(true);
    const K = kerbeBei(A, beta), P = (x, z) => new V(x, 0, z).applyQuaternion(a.q).add(a.p);
    this.nock = P(0, z); this.sehnenLinie = [P(-K.x, K.z), P(-breite, z), P(breite, z), P(K.x, K.z)]; this._sehneZeichnen(this.sehnenLinie, A.dicke);
    const modus = pose.pfeil || null, pf = k.pfeil; this.pfeilModus = modus; this.pfeilZeigen(!!modus); if (!pf) return;
    if (modus === 'rille') { pf.position.set(0, 0, a.bolzen || 0).applyQuaternion(a.q).add(a.p); pf.quaternion.copy(a.q); }
    else if (modus) { pf.position.copy(pose.pfeilP); pf.quaternion.copy(pose.pfeilQ); }
    pf.updateMatrixWorld(true);
  }
  _requisiten(pose) {
    if (this.satz.armbrust) { this._armbrustStellen(pose); return; }
    if (!this.sehne) return;
    const b = this.satz.bogen, bo = this.k.bogen, lok = q => { const m = bo.worldToLocal(this.innen.localToWorld(q.clone())); return { h: m.dot(b.hoch), v: m.dot(b.vorn), x: m.dot(b.quer) }; };
    let N = null; const H = this.haken('r');
    if (pose.sehne === 'hand') { N = lok(H); if (N.v > this.sehnenRuheV()) N = { ...N, v: this.sehnenRuheV() }; }
    this._bogenBiegen(N, pose.schwingung || 0);
    const modus = pose.pfeil || null; this.pfeilModus = modus; this.pfeilZeigen(!!modus);
    if (!modus) { this.k.pfeil?.updateMatrixWorld(true); return; }
    const pf = this.k.pfeil, hoch = b.hoch.clone().applyQuaternion(bo.getWorldQuaternion(new Q())).applyQuaternion(this.innen.getWorldQuaternion(new Q()).invert());
    if (modus === 'sehne') {
      const n = this.nock.clone(), r = this.innen.worldToLocal(bo.localToWorld(b.quer.clone().multiplyScalar(b.auflage.x).addScaledVector(b.hoch, b.auflage.h)));
      pf.position.copy(n); pf.quaternion.copy(rahmen(r.sub(n), hoch));
    } else {
      pf.position.copy(H);                                                  // Nocke in den Fingern, Richtung gibt der Clip vor
      if (pose.pfeilQ) pf.quaternion.copy(pose.pfeilQ);
      else { const hq = this.k.hand_r.getWorldQuaternion(new Q()).premultiply(this.innen.getWorldQuaternion(new Q()).invert()), h = handRahmen(this.rig, 'r'); pf.quaternion.copy(rahmen(h.lang.applyQuaternion(hq), h.hoch.applyQuaternion(hq))); }
    }
    pf.updateMatrixWorld(true);
  }
  sehnenRuheV() { const b = this.satz.bogen; return (b.bruecke ? b.bruecke.v : b.nocke.v); }
  _bogenBiegen(N, schwing) {
    const b = this.satz.bogen; let beta = 0;
    if (N) {
      // gleiche Sehnenlänge: Wurfarme so weit biegen, bis beide Hälften zusammen passen
      let lo = 0, hi = 1.6; const L = b.sehnenlaenge;
      for (let i = 0; i < 26; i++) { beta = (lo + hi) / 2; const l = sehnenHaelfte(b, beta, N, 1).laenge + sehnenHaelfte(b, beta, N, -1).laenge; if (l > L) lo = beta; else hi = beta; }
    }
    this.biegung = beta;
    const a = beta / b.stufen.length;
    for (let i = 1; i <= b.stufen.length; i++) { this.k['bogen_oben' + i].quaternion.setFromAxisAngle(b.quer, -a); this.k['bogen_unten' + i].quaternion.setFromAxisAngle(b.quer, a); }
    this.k.bogen.updateMatrixWorld(true);
    const o = sehnenHaelfte(b, beta, N, 1), u = sehnenHaelfte(b, beta, N, -1), x = N ? N.x || 0 : 0;
    const P = (q, vz, x = 0) => b.hoch.clone().multiplyScalar(q.h * vz).addScaledVector(b.vorn, q.v).addScaledVector(b.quer, x);
    const mitte = N ? P({ h: N.h, v: N.v }, 1, x) : P({ h: b.auflage.h, v: o.M.v + schwing }, 1);
    const linie = [P(u.K, -1), u.B ? P(u.B, -1) : null, mitte, o.B ? P(o.B, 1) : null, P(o.K, 1)].filter(Boolean);
    const bo = this.k.bogen, inn = linie.map(q => this.innen.worldToLocal(bo.localToWorld(q)));
    this.nock = inn[linie.indexOf(mitte)].clone(); this.sehnenLinie = inn;
    this._sehneZeichnen(inn);
  }
  _sehneBauen() {
    const n = 6, max = 5, g = new THREE.BufferGeometry(); this._sn = n;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * max * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * max * 3), 3));
    const ix = []; for (let i = 0; i < max - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; ix.push(a, b, a + n, b, b + n, a + n); }
    g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 3);
    const m = new THREE.Mesh(g, this.satz.stoffe.sehne ||= new THREE.MeshStandardMaterial({ color: 0xcfc3a4, roughness: 0.7 })); m.castShadow = true; m.name = 'sehne'; this.innen.add(m); return m;
  }
  _sehneZeichnen(p, r = 0.0016) {
    const g = this.sehne.geometry, P = g.attributes.position, N = g.attributes.normal, n = this._sn, max = 5;
    for (let i = 0; i < max; i++) {
      const c = p[Math.min(i, p.length - 1)], d = p[Math.min(i + 1, p.length - 1)].clone().sub(p[Math.max(0, Math.min(i, p.length - 1) - 1)]).normalize();
      const u = Math.abs(d.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0); u.addScaledVector(d, -u.dot(d)).normalize(); const w = new V().crossVectors(d, u);
      for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a), nx = u.x * cx + w.x * sx, ny = u.y * cx + w.y * sx, nz = u.z * cx + w.z * sx; const k = i * n + j; P.setXYZ(k, c.x + nx * r, c.y + ny * r, c.z + nz * r); N.setXYZ(k, nx, ny, nz); }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  entsorgen() { this.objekt.removeFromParent(); this.sehne?.geometry.dispose(); this.skelett.dispose(); }
}
