// Grenzwacht – Nachschwingen: Umhang, Gugelzipfel, Federbusch, Bart, Gürteltasche, Gürtelende und Schöße.
//
//   const ns = erzeugeNachschwingen(figur, { staerke: 1 });      // figur aus skelett.js
//   je Bild:  figur.anwenden(pose);  ns.update(dt);              // dt = Spielzeit (bei 4× Tempo also das Vierfache)
//   beim Einblenden oder Versetzen:  ns.zuruecksetzen();         // startet eingependelt, kein Anfangszucken
//   ns.staerke = 0;                                              // aus: Stoff läuft nur noch mit dem Rumpf mit (~0,01 ms)
//
// Verfahren
// - Das Tuch ist ein Netz aus wenigen Teilchen in echten Metern im Weltraum. Oben hängt es an den mitbewegten Schultern,
//   sonst wirken Schwerkraft, Trägheit, Luft und Wind. Feste Längen (XPBD in festen Teilschritten) machen es bei jedem
//   Zeitschritt stabil.
// - Zusammenstöße: Beim Bau werden unter dem Tuch die äußersten Punkte der echten Figur gesucht (Rücken, Rock, Beine,
//   Stiefel). Sie laufen mit ihren eigenen Hautgewichten mit und schieben die Tuchfläche nach außen, der Köcher und sein
//   Gurt schieben sie nach innen. So passt es für jede Kleidung, ohne dass Maße oder Punktnummern im Code stehen.
//   Arme, Unterschenkel und Fersen zählen zusätzlich als Kugeln auf der Knochenachse.
// - Der Bart (Zwerg) besteht aus drei Strängen. Oben hält ihn das Kinn, unten hängt er frei und stößt an die Vorderseite von Brust, Bauch
//   und Gürtel (Höhenfeld aus der echten Figur), an die Säule der Armbrust und an die Unterarme.
// - Die Knochen werden aus dem Netz gestellt (Lage und Rahmen je Feld); das Verformen übernimmt die Grafikkarte.
import * as THREE from 'three';
import { gewichter } from './skelett.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const klemme = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;

// Einstellungen in echten Einheiten (Meter, Sekunden)
export const STOFFWERTE = {
  umhang: { schwere: 9.81, luftQuer: 1.0, luftLaengs: 0.12, daempfung: 0.9, glaetten: 7, stauchen: 0.10, scheren: 0.10, biegenLang: 0.05, biegenQuer: 0.10, sitz: [14, 6, 1.5, 0.3, 0, 0], reibung: 0.10, abstand: 0.005, mitnahme: 0.25 },
  busch: { omega: 17, daempfung: 0.22, schwere: 1.5, grenze: 40, luft: 0.5 },
  zipfel: { omega: 5, daempfung: 0.30, schwere: 9.81, grenze: 45, luft: 0.6 },
  bart: { omega: [15, 9.5, 7], daempfung: 0.42, schwere: 9.81, luft: 0.9, quer: 0.35, weich: 0.7, mitnahme: 0.35 },   // omega: Steife je Stelle von oben nach unten
};
const SCHRITT = 1 / 120;              // längster Teilschritt
const MAX_SCHRITTE = 24;              // Ruckler bis 0,2 s werden voll nachgerechnet, längere gekürzt

// ====================================================================== Vorbereitung je Bausatz (einmal)
const plaene = new WeakMap();
function planFuer(satz) { let p = plaene.get(satz); if (!p) plaene.set(satz, p = bauePlan(satz)); return p; }

// Zusätzliche Schwungknochen an den Bausatz hängen. Figuren, die danach gebaut werden, haben sie von selbst; bei schon
// gebauten ergänzt sie der Konstruktor von Nachschwingen (siehe „ergaenze“).
function neuerKnochen(satz, name, eltern, pos) {
  if (satz.index[name] == null) { satz.index[name] = satz.knochen.length; satz.knochen.push({ name, eltern, pos: new V() }); }
  satz.knochen[satz.index[name]].pos.copy(pos);
}
function ergaenze(figur) {
  const { satz, k, skelett } = figur, b = skelett.bones, n = b.length;
  for (let i = n; i < satz.knochen.length; i++) { const { name, eltern } = satz.knochen[i], neu = new THREE.Bone(); neu.name = name; k[name] = neu; (eltern ? k[eltern] : figur.innen).add(neu); b.push(neu); skelett.boneInverses.push(new THREE.Matrix4()); }
  satz.knochen.forEach(({ pos }, i) => skelett.boneInverses[i].makeTranslation(-pos.x, -pos.y, -pos.z));
  if (b.length > n) { skelett.dispose(); skelett.init(); }
}

function bauePlan(satz) {
  const f = satz.federn, plan = { tuecher: [], ketten: [] }, L = leser(satz);
  if (f.umhang) plan.tuecher.push(tuchPlan(satz, L, 'umhang'));
  for (const n of ['busch', 'zipfel']) if (f[n]) plan.ketten.push(kettenPlan(satz, L, n, f[n].punkte));
  if (f.bart) plan.baerte = [bartPlan(satz, f.bart)];
  return plan;
}

// Punkte der zusammengefassten Netze mit ihren Gewichten lesen
function leser(satz) {
  const namen = satz.knochen.map(k => k.name), liste = [];
  for (const { klasse, geo } of satz.netze) {
    const P = geo.attributes.position.array, I = geo.attributes.skinIndex.array, W = geo.attributes.skinWeight.array;
    for (let i = 0; i < P.length / 3; i++) {
      let haupt = 0; for (let j = 1; j < 4; j++) if (W[i * 4 + j] > W[i * 4 + haupt]) haupt = j;
      liste.push({ x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2], I, W, geo, nr: i, i: i * 4, haupt: namen[I[i * 4 + haupt]], klasse });
    }
  }
  const gewichte = p => { const g = []; for (let j = 0; j < 4; j++) if (p.W[p.i + j] > 0) g.push([namen[p.I[p.i + j]], p.W[p.i + j]]); return g; };
  return { liste, gewichte };
}

// Netz des Umhangs aus der Geometrie: S Spalten von Kante zu Kante, jede bis zu ihrem eigenen Saumpunkt, R Felder lang
function umhangNetz(punkte, f) {
  const { R, S, oben } = f, hinten = punkte.filter(q => q.z < 0.02), ruhe = new Float64Array((R + 1) * S * 3), kanten = [];
  // linke und rechte Tuchkante je Höhe; unterhalb des schräg geschnittenen Saums gilt die letzte volle Breite weiter
  const unten = hinten.reduce((m, q) => Math.min(m, q.y), 9), H = 40, band = (oben - unten) / H; let voll = 0;
  for (let i = 0; i <= H; i++) {
    const y = oben - i * band, r = hinten.filter(q => Math.abs(q.y - y) < band); let a = 9, b = -9; for (const q of r) { a = Math.min(a, q.x); b = Math.max(b, q.x); }
    if (i > H * 0.5 && b - a < voll * 0.97) { kanten.push([...kanten[i - 1]]); continue; } voll = b - a; kanten.push([a, b]);
  }
  const kante = y => { const t = klemme((oben - y) / band, 0, H - 1e-6), i = t | 0, g = t - i; return [0, 1].map(k => kanten[i][k] * (1 - g) + kanten[i + 1][k] * g); };
  for (let j = 0; j < S; j++) {
    const t = j / (S - 1), xBei = y => { const [a, b] = kante(y); return a + (b - a) * (0.012 + 0.976 * t); };
    const xs = xBei(unten), saum = hinten.filter(q => Math.abs(q.x - xs) < 0.018).reduce((m, q) => Math.min(m, q.y), 9);
    for (let i = 0; i <= R; i++) {
      const y = oben + (saum - oben) * i / R, x = xBei(y), yz = Math.max(y, saum + 0.012); let r = [];
      for (let w = 0.014; r.length < 6 && w < 0.1; w *= 1.5) r = hinten.filter(q => Math.abs(q.y - yz) < w && Math.abs(q.x - x) < w);
      // ausgedünnte Spielfassung: liegt kein Tuchpunkt in der Suchweite, gelten die vier nächsten
      if (!r.length) r = hinten.map(q => [Math.hypot(q.x - x, q.y - yz), q]).sort((m, n) => m[0] - n[0]).slice(0, 4).map(q => q[1]);
      const z = r.map(q => q.z); ruhe.set([x, y, (Math.min(...z) + Math.max(...z)) / 2], (i * S + j) * 3);
    }
  }
  return ruhe;
}
// Gewichte der Tuchpunkte neu und stetig aus der Lage auf dem Netz; oben weicher Übergang in den Schulterstoff.
// Solange die Schwungknochen starr am Brustkorb hängen, ändert das nichts am Aussehen der Figur.
function umhangGewichte(satz, T, punkte, f, G) {
  const { R, S } = f, z = { u: 0, v: 0, d: 0, n: [0, 0, 0] }, GL = [], pt = new V(), ix = n => satz.index[n], neu = new Set();
  for (const p of punkte) {
    pt.set(p.x, p.y, p.z); const g = [];
    const frei = weich(f.oben + 0.04, f.oben - 0.10, p.y) * weich(0.055, 0, p.z);
    if (frei < 1) { const c = sammle(G(['cape'], pt, GL)).sort((a, b) => b[1] - a[1]).slice(0, frei > 0 ? 2 : 4), s = c.reduce((a, q) => a + q[1], 0); for (const [n, w] of c) g.push([n, w / s * (1 - frei)]); }
    if (frei > 0) {
      lotRuhe(T, p, z); const v = klemme(z.v - 0.5, 0, R - 1), i = Math.min(R - 2, v | 0), fv = v - i, u = klemme(z.u, 0, S - 1), j = Math.min(S - 2, u | 0), fu = u - j;
      for (const [a, b, w] of [[j, i, (1 - fu) * (1 - fv)], [j + 1, i, fu * (1 - fv)], [j, i + 1, (1 - fu) * fv], [j + 1, i + 1, fu * fv]]) g.push([`umhang_${a}_${b}`, w * frei]);
    }
    schreibe(p, sammle(g), ix); neu.add(p.geo);
  }
  for (const g of neu) g.attributes.skinIndex.needsUpdate = g.attributes.skinWeight.needsUpdate = true;
}
function schreibe(p, g, ix) { g.sort((a, b) => b[1] - a[1]); let s = 0; for (let j = 0; j < 4; j++) s += g[j]?.[1] || 0; for (let j = 0; j < 4; j++) { p.I[p.i + j] = g[j] ? ix(g[j][0]) : 0; p.W[p.i + j] = g[j] ? g[j][1] / s : 0; } }
const weich = (a, b, x) => { const t = klemme((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const UMHANG = { S: 5, R: 6 };          // Spalten und Felder je Spalte
function tuchPlan(satz, leser, art) {
  const { R, S } = UMHANG, N = (R + 1) * S, id = (i, j) => i * S + j, eigen = new Set(), tuch = [], koerper = [], G = gewichter(satz.rig), f = { R, S, oben: satz.rig.p.oberarm_l.y - 0.035 };
  const istTuch = p => { for (let j = 0; j < 4; j++) if (p.W[p.i + j] > 0 && /^umhang_/.test(satz.knochen[p.I[p.i + j]].name)) return true; return false; };
  const eigene = satz.bereiche && Object.entries(satz.bereiche).filter(([n]) => /^rumpf_umhang(_saum)?$/.test(n)).flatMap(([, b]) => b);
  for (const p of leser.liste) (eigene ? eigene.some(b => b.klasse === p.klasse && p.nr >= b.von && p.nr < b.bis) : istTuch(p)) ? tuch.push(p) : koerper.push(p);
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) eigen.add(`umhang_${j}_${i}`);
  const ruhe = umhangNetz(tuch, f), T = { art, R, S, N, ruhe, namen: [...eigen], fest: [], kanten: [] };
  T.namen.forEach((n, k) => neuerKnochen(satz, n, 'brust', new V().fromArray(ruhe, k * 3)));
  umhangGewichte(satz, T, tuch, f, G);
  // Aufhängung: oberste Reihe läuft wie der Stoff an den Schultern mit
  for (let j = 0; j < S; j++) { const q = new V(ruhe[j * 3], ruhe[j * 3 + 1], ruhe[j * 3 + 2]); T.fest.push({ ort: [q.x, q.y, q.z], g: sammle(G(['cape'], q, [])) }); }
  // Kanten: längs, quer, schräg (a, b, Länge, Härte bei Zug, Härte bei Stauchung)
  const d = (a, b) => Math.hypot(ruhe[a * 3] - ruhe[b * 3], ruhe[a * 3 + 1] - ruhe[b * 3 + 1], ruhe[a * 3 + 2] - ruhe[b * 3 + 2]);
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) T.kanten.push([id(i, j), id(i + 1, j), d(id(i, j), id(i + 1, j)), 1, 1]);
  for (let i = 1; i <= R; i++) for (let j = 0; j < S - 1; j++) T.kanten.push([id(i, j), id(i, j + 1), d(id(i, j), id(i, j + 1)), 0.9, 'stauchen']);
  for (let i = 0; i < R; i++) for (let j = 0; j < S - 1; j++) for (const [a, b] of [[id(i, j), id(i + 1, j + 1)], [id(i, j + 1), id(i + 1, j)]]) T.kanten.push([a, b, d(a, b), 'scheren', 'scheren']);
  // Rückleine: kein Punkt weiter von der Aufhängung weg als seine Fadenlänge
  T.faden = new Float64Array(N); for (let i = 1; i <= R; i++) for (let j = 0; j < S; j++) T.faden[id(i, j)] = T.faden[id(i - 1, j)] + d(id(i, j), id(i - 1, j));
  // Dicke und modellierte Falten: kleinster und größter Abstand der Tuchpunkte von der Netzfläche
  const F = 4, B = (S - 1) * F + 1, H = R * F + 1, innen = new Float64Array(B * H).fill(NaN), aussen = new Float64Array(B * H).fill(NaN);
  const suche = { u: 0, v: 0, d: 0, n: [0, 0, 0] };
  for (const p of tuch) {
    if (!lotRuhe(T, p, suche) || suche.v < -0.1 || suche.v > R + 0.2) continue;
    const a = Math.round(klemme(suche.u, 0, S - 1) * F), b = Math.round(klemme(suche.v, 0, R) * F), k = b * B + a;
    innen[k] = Number.isNaN(innen[k]) ? suche.d : Math.min(innen[k], suche.d); aussen[k] = Number.isNaN(aussen[k]) ? suche.d : Math.max(aussen[k], suche.d);
  }
  fuelle(innen, B, H); fuelle(aussen, B, H);
  T.F = F; T.B = B; T.H = H; T.innen = innen; T.aussen = aussen;
  const dicke = (feld, u, v) => feld[Math.round(klemme(v, 0, R) * F) * B + Math.round(klemme(u, 0, S - 1) * F)];
  // Stützpunkte: je Rasterfeld der äußerste Körperpunkt unter dem Tuch und der innerste Punkt darüber (Köcher, Gurt)
  const KB = 9, drin = new Map(), drauf = new Map();
  for (const p of koerper) {
    if (p.z > 0.12 || p.y > f.oben + 0.05 || /^(bogen|pfeil|armbrust|buegel|bart|hand|finger|daumen|busch|kopf|hals|unterarm|ellbogen|handgelenk)/.test(p.haupt)) continue;
    if (!lotRuhe(T, p, suche) || suche.u < -0.35 || suche.u > S - 0.65 || suche.v < -0.4) continue;
    const u = suche.u, v = suche.v, dI = suche.d - dicke(innen, u, v), dA = suche.d - dicke(aussen, u, v);
    const fein = v < 1.4, b = Math.round((u + 0.35) / (S - 0.3) * (fein ? 12 : KB - 1)), h = fein ? Math.round(v * 4) : 10 + Math.round(v * 1.8), k = h * 100 + b;   // an den Schultern dichter
    if (suche.d > (dicke(innen, u, v) + dicke(aussen, u, v)) / 2) { if (v <= R + 0.1 && (!drauf.has(k) || dA < drauf.get(k).d)) drauf.set(k, { p, d: dA, u, v }); }
    else if (!drin.has(k) || dI > drin.get(k).d) drin.set(k, { p, d: dI, u, v });
  }
  T.stuetzen = [];
  for (const { p, d, u, v } of drin.values()) if (d > -0.30) T.stuetzen.push({ ort: [p.x, p.y, p.z], g: leser.gewichte(p), u, v, r: 0, luft: -d, seite: 1, tief: 0.10 });
  for (const { p, d, u, v } of drauf.values()) if (d < 0.05) T.stuetzen.push({ ort: [p.x, p.y, p.z], g: leser.gewichte(p), u, v, r: 0, luft: d, seite: -1, tief: 0.06 });
  // Kugeln auf den Gliedachsen: Arme, Unterschenkel, Fersen
  const p = satz.rig.p, glied = (knochen, a, b, von, bis, n, filter) => {
    const A = p[a], D = p[b].clone().sub(A), l2 = D.lengthSq();
    const nah = koerper.filter(q => filter.test(q.haupt)).map(q => { const w = new V(q.x, q.y, q.z).sub(A), t = w.dot(D) / l2; return { t, r: w.addScaledVector(D, -t).length() }; });
    for (let i = 0; i < n; i++) {
      const t = von + (bis - von) * i / (n - 1), o = A.clone().addScaledVector(D, t), rs = nah.filter(q => Math.abs(q.t - t) < 0.08).map(q => q.r).sort((x, y) => x - y);
      if (!rs.length) continue; const r = rs[Math.floor(rs.length * 0.9)];
      if (!lotRuhe(T, o, suche)) { suche.u = o.x > 0 ? S : -1; suche.v = 0; }
      T.stuetzen.push({ ort: [o.x, o.y, o.z], g: [[knochen, 1]], u: suche.u, v: suche.v, r, luft: Math.max(0.0, -(suche.d + r)), seite: 1, tief: r + 0.02, kugel: true });
    }
  };
  for (const s of ['l', 'r']) {
    glied('oberarm_' + s, 'oberarm_' + s, 'unterarm_' + s, 0.45, 1, 3, new RegExp(`^(oberarm\\d?|ellbogen\\d)_${s}`));
    glied('unterarm_' + s, 'unterarm_' + s, 'hand_' + s, 0.25, 0.9, 3, new RegExp(`^(unterarm\\d?|ellbogen\\d)_${s}`));
    glied('unterschenkel_' + s, 'unterschenkel_' + s, 'fuss_' + s, 0.15, 1.0, 4, new RegExp(`^(unterschenkel|knie\\d)_${s}`));
    glied('fuss_' + s, 'fuss_' + s, 'zehen_' + s, -0.25, 1, 3, new RegExp(`^(fuss|zehen)_${s}`));
  }
  // Sitz: die oberen Reihen sind zwischen Rücken, Köcher und Gurt gehalten und wollen dorthin zurück. Dieselben Punkte
  // geben die Startlage und die Lage bei abgeschaltetem Nachschwingen.
  T.sitz = []; for (let i = 1; i <= R; i++) for (let j = 0; j < S; j++) { const q = new V().fromArray(ruhe, id(i, j) * 3), g = []; G(['rumpf'], q, g); T.sitz.push({ ort: q.toArray(), g: sammle(g) }); }
  T.punkte = [...T.fest, ...T.sitz, ...T.stuetzen];
  return T;
}
function fuelle(f, B, H) {                                                   // Lücken im Raster aus Nachbarn schließen
  for (let r = 0; r < 40 && f.some(Number.isNaN); r++) { const alt = f.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) if (Number.isNaN(alt[y * B + x])) { let s = 0, n = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < B && Y < H && !Number.isNaN(alt[Y * B + X])) { s += alt[Y * B + X]; n++; } } if (n) f[y * B + x] = s / n; } }
  for (let i = 0; i < f.length; i++) if (Number.isNaN(f[i])) f[i] = 0;
}
const sammle = g => { const m = new Map(); let s = 0; for (const [n, w] of g) if (w > 1e-4) { m.set(n, (m.get(n) || 0) + w); s += w; } return [...m].map(([n, w]) => [n, w / s]); };
// Lot eines Punktes auf die ruhende Netzfläche: u (Spalte), v (Reihe), d (Abstand, außen positiv)
function lotRuhe(T, p, aus) {
  let beste = 1e9, u = 0, v = 0; const X = T.ruhe, S = T.S;
  for (let k = 0; k < T.N; k++) { const a = X[k * 3] - p.x, b = X[k * 3 + 1] - p.y, c = X[k * 3 + 2] - p.z, q = a * a + b * b + c * c * 0.2; if (q < beste) { beste = q; u = k % S; v = (k / S) | 0; } }
  const z = flaeche; aus.u = u; aus.v = v;
  for (let i = 0; i < 8; i++) { if (!lot(X, S, T.R, p.x, p.y, p.z, aus.u, aus.v, 1)) return false; aus.u = z.u; aus.v = z.v; }
  lot(X, S, T.R, p.x, p.y, p.z, aus.u, aus.v, 0); aus.d = -z.d; aus.n[0] = z.nx; aus.n[1] = z.ny; aus.n[2] = z.nz; return true;
}
// Ein Newtonschritt für den Lotfußpunkt auf der Netzfläche; schreibt nach „flaeche“ (keine Objekte je Aufruf)
const flaeche = { u: 0, v: 0, i: 0, j: 0, fu: 0, fv: 0, nx: 0, ny: 0, nz: 0, d: 0 };
function lot(X, S, R, px, py, pz, u, v, schritt) {
  let j = u | 0, i = v | 0; if (u < 0) j = 0; if (v < 0) i = 0; if (j > S - 2) j = S - 2; if (i > R - 1) i = R - 1;
  const fu = u - j, fv = v - i, a = (i * S + j) * 3, b = a + 3, c = a + S * 3, e = c + 3;
  const x0 = X[a], y0 = X[a + 1], z0 = X[a + 2], ux = X[b] - x0, uy = X[b + 1] - y0, uz = X[b + 2] - z0, vx = X[c] - x0, vy = X[c + 1] - y0, vz = X[c + 2] - z0;
  const wx = X[e] - X[c] - ux, wy = X[e + 1] - X[c + 1] - uy, wz = X[e + 2] - X[c + 2] - uz;
  const tux = ux + wx * fv, tuy = uy + wy * fv, tuz = uz + wz * fv, tvx = vx + wx * fu, tvy = vy + wy * fu, tvz = vz + wz * fu;
  // Punkt minus Fläche
  const rx = px - (x0 + ux * fu + vx * fv + wx * fu * fv), ry = py - (y0 + uy * fu + vy * fv + wy * fu * fv), rz = pz - (z0 + uz * fu + vz * fv + wz * fu * fv);
  let nx = tuy * tvz - tuz * tvy, ny = tuz * tvx - tux * tvz, nz = tux * tvy - tuy * tvx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (l < 1e-7) return false; nx /= l; ny /= l; nz /= l;
  const o = flaeche; o.i = i; o.j = j; o.fu = fu; o.fv = fv; o.nx = nx; o.ny = ny; o.nz = nz; o.d = -(rx * nx + ry * ny + rz * nz);
  if (schritt) {
    const uu = tux * tux + tuy * tuy + tuz * tuz, vv = tvx * tvx + tvy * tvy + tvz * tvz, uv = tux * tvx + tuy * tvy + tuz * tvz, ru = rx * tux + ry * tuy + rz * tuz, rv = rx * tvx + ry * tvy + rz * tvz;
    const det = uu * vv - uv * uv; if (det < 1e-12) return false;
    o.u = klemme(u + klemme((ru * vv - rv * uv) / det, -0.7, 0.7) * schritt, -1.5, S + 0.5); o.v = klemme(v + klemme((rv * uu - ru * uv) / det, -0.7, 0.7) * schritt, -1.5, R + 3);
  }
  return true;
}
function kettenPlan(satz, leser, art, punkte) {
  const n = punkte.length, eltern = { busch: 'kopf', zipfel: 'brust' }[art];
  const K = { art, eltern, n, ruhe: punkte.map(p => [p.x, p.y, p.z]), namen: [1, 2, 3].map(i => art + i), stuetzen: [] };
  K.punkte = [{ ort: K.ruhe[0], g: [[eltern, 1]] }];
  return K;
}

// Bart: Stränge mit ihren Stellen und ein Höhenfeld der Vorderseite (Haut und Kleidung von Hals, Rumpf und Becken) in der Ruhepose
const FELD = { dx: 0.02, b: 0.18, unten: 0.10, oben: 0.10 };
function bartPlan(satz, f) {
  const rig = satz.rig.p, y0 = rig.oberschenkel_l.y - FELD.unten, y1 = rig.hals.y + FELD.oben, B = Math.round(2 * FELD.b / FELD.dx) + 1, H = Math.ceil((y1 - y0) / FELD.dx) + 1, feld = new Float64Array(B * H).fill(-9);
  for (const [name, l] of Object.entries(satz.bereiche)) {
    if (!/^(rumpf|hals|becken)(_|$)/.test(name) || /_(umhang|spitzhacke|koecher|bolzentasche|tasche|anhaenger)/.test(name)) continue;
    for (const b of l) { const P = satz.netze.find(n => n.klasse === b.klasse).geo.attributes.position; for (let i = b.von; i < b.bis; i++) { const z = P.getZ(i), j = Math.round((P.getX(i) + FELD.b) / FELD.dx), k = Math.round((P.getY(i) - y0) / FELD.dx); if (z > -0.02 && j >= 0 && j < B && k >= 0 && k < H) feld[k * B + j] = Math.max(feld[k * B + j], z); } }
  }
  for (let r = 0; r < 12; r++) { const alt = feld.slice(); let leer = 0; for (let k = 0; k < H; k++) for (let j = 0; j < B; j++) if (alt[k * B + j] < -1) { let s = 0, n = 0; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = j + a, y = k + b; if (x >= 0 && x < B && y >= 0 && y < H && alt[y * B + x] > -1) { s += alt[y * B + x]; n++; } } if (n) feld[k * B + j] = s / n; else leer++; } if (!leer) break; }
  const T = { art: 'bart', B, H, y0, feld, straenge: [], punkte: [], namen: [], yRumpf: rig.rumpf.y, yBrust: rig.brust.y };
  const front = (x, y) => feldWert(T, x, y, _fw).z;
  for (const s of ['mitte', 'l', 'r']) if (f[s]) {
    const ruhe = f[s].punkte.map(p => p.clone()), mass = f[s].mass, S = { name: s, ruhe, namen: [1, 2, 3].map(i => `bart_${s}${i}`), mass, proben: [] };
    // Prüfstellen: Knoten und Streckenmitten; nie mehr Abstand verlangen, als in der Ruhepose da ist
    for (let i = 0; i < ruhe.length - 1; i++) for (const u of i ? [0.5, 1] : [1]) { const p = ruhe[i].clone().lerp(ruhe[i + 1], u), dick = mass[i][1] + (mass[i + 1][1] - mass[i][1]) * u, breit = mass[i][0] + (mass[i + 1][0] - mass[i][0]) * u; S.proben.push({ i, u, soll: Math.min(dick + 0.003, p.z - front(p.x, p.y)), breit }); }
    T.straenge.push(S); T.namen.push(...S.namen); T.punkte.push({ ort: ruhe[0].toArray(), g: [['kopf', 1]] });
  }
  return T;
}
const _fw = { z: 0, gx: 0, gy: 0 };
function feldWert(T, x, y, o) {
  const a = klemme((x + FELD.b) / FELD.dx, 0, T.B - 1.001), b = klemme((y - T.y0) / FELD.dx, 0, T.H - 1.001), j = a | 0, k = b | 0, u = a - j, w = b - k, F = T.feld, q = k * T.B + j, p = F[q], r = F[q + 1], s = F[q + T.B], t = F[q + T.B + 1];
  o.z = (p * (1 - u) + r * u) * (1 - w) + (s * (1 - u) + t * u) * w; o.gx = klemme(((r - p) * (1 - w) + (t - s) * w) / FELD.dx, -1.5, 1.5); o.gy = klemme(((s - p) * (1 - u) + (t - r) * u) / FELD.dx, -1.5, 1.5); return o;
}

// ====================================================================== Laufzeit je Figur
let zaehler = 0;
export function erzeugeNachschwingen(figur, opt = {}) { return new Nachschwingen(figur, opt); }

class Nachschwingen {
  // teile: nur diese Arten rechnen, z. B. ['umhang'] · qualitaet: 2 = voll, 1 = sparsam (halbe Teilschritte)
  constructor(figur, { teile = null, staerke = 1, qualitaet = 2, wind = null } = {}) {
    this.figur = figur; this.plan = planFuer(figur.satz); this.qualitaet = qualitaet; this.nummer = zaehler++; this.zeit = this.nummer * 7.31;
    this.wind = new V(0.5, 0, 0.35); if (wind) this.wind.copy(wind);          // Welt, m/s im Figurmaß
    this.werte = structuredClone(STOFFWERTE); this.neu = true; this._staerke = 0; ergaenze(figur);
    const will = a => !teile || teile.includes(a);
    this.punkte = new Punkte(figur);
    this.tuecher = this.plan.tuecher.filter(t => will(t.art)).map(t => new Tuch(t, this.punkte));
    this.ketten = this.plan.ketten.filter(k => will(k.art)).map(k => new Kette(k, this.punkte));
    this.ketten.push(...(this.plan.baerte || []).filter(k => will(k.art)).map(k => new Bart(k, this.punkte)));
    this.alle = [...this.tuecher, ...this.ketten]; this.leer = !this.alle.length; this.brust = figur.k.brust; this.alt = { q: new Q(), p: new V() };
    // Die Schwungknochen hängen direkt am Figurraum und bekommen fertige Matrizen
    for (const t of this.alle) for (const n of t.namen) { const b = figur.k[n]; figur.innen.add(b); b.matrixAutoUpdate = false; }
    this.staerke = staerke;
  }
  get staerke() { return this._staerke; }
  set staerke(s) { s = Math.max(0, +s || 0); if (s > 0 && !this._staerke) this.neu = true; this._staerke = s; }
  get statistik() { return { teilchen: this.alle.reduce((a, t) => a + t.N, 0), stuetzpunkte: this.punkte.n, knochen: this.alle.reduce((a, t) => a + t.knochen.length, 0) }; }
  zuruecksetzen() { this.neu = true; }
  schritt(dt, wind) { if (wind) this.wind.copy(wind); this.update(dt); }       // gleiche Bedienung wie im Abspieler

  update(dt) {
    if (this.leer || !(dt >= 0)) return;
    const { innen } = this.figur, e = innen.matrixWorld.elements;
    this.s = Math.hypot(e[0], e[1], e[2]) || 1; this.bild = (this.bild || 0) + 1;
    this.punkte.lies(1 / this.s);
    _im.copy(innen.matrixWorld).invert();
    if (!this._staerke) { for (const t of this.alle) { t.ruhig(); t.stelle(this.figur, _im, this.s); } return; }
    _bm.copy(this.brust.matrixWorld).decompose(_p, _q, _sk); _p.multiplyScalar(1 / this.s);
    let n, h;
    if (this.neu) { for (const t of this.alle) { t.start(); t.proBild = 0; } this.punkte.merke(); n = 0; h = SCHRITT; this.alt.q.copy(_q); this.alt.p.copy(_p); }
    else { dt = Math.min(dt, MAX_SCHRITTE * SCHRITT); n = Math.max(1, Math.ceil(dt / SCHRITT / (this.qualitaet < 2 ? 2 : 1) - 1e-6)); h = dt / n; }
    if (this.neu) {                                                          // einpendeln lassen: starke Dämpfung, kein Wind
      for (let i = 0; i < 60; i++) for (const t of this.alle) { t.schritt(h, 1, this, 0); t.bremse(0.80); }
      for (const t of this.alle) t.bremse(0);
      this.neu = false;
    } else if (dt > 0) {
      this._mitnehmen(dt); for (const t of this.alle) t.proBild = 1 / dt;
      for (let i = 1; i <= n; i++) { this.zeit += h; const boe = this._boe(); for (const t of this.alle) t.schritt(h, i / n, this, boe); }
      this.punkte.merke();
    }
    for (const t of this.alle) t.stelle(this.figur, _im, this.s);
  }
  // Böen: ruhige Überlagerung, je Figur zeitversetzt
  _boe() { const t = this.zeit; return 0.62 + 0.28 * Math.sin(t * 0.9) + 0.22 * Math.sin(t * 2.17 + 1.3) + 0.10 * Math.sin(t * 5.3 + 0.7); }
  // Ein Teil der Rumpfbewegung nimmt den Stoff starr mit (zähmt schnelle Drehungen). Sprünge der Figur werden ganz mitgenommen.
  _mitnehmen(dt) {
    _dq.copy(this.alt.q).invert().premultiply(_q); if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w);
    const winkel = 2 * Math.acos(klemme(_dq.w, -1, 1)), weg = _p.distanceTo(this.alt.p);
    const maxW = Math.min(1.6, 14 * dt + 0.05), maxP = Math.min(0.9, 9 * dt + 0.02), st = Math.min(1, this._staerke);
    for (const t of this.alle) {
      const m = 1 - (1 - (t.werte(this).mitnahme ?? 0.1)) * st;
      const fW = Math.max(m, winkel > maxW ? 1 - maxW * (1 - m) / winkel : 0), fP = Math.max(m, weg > maxP ? 1 - maxP * (1 - m) / weg : 0);
      _tq.identity().slerp(_dq, fW); _r3.makeRotationFromQuaternion(_tq);
      const R = _r3.elements, ax = this.alt.p.x, ay = this.alt.p.y, az = this.alt.p.z, bx = ax + (_p.x - ax) * fP, by = ay + (_p.y - ay) * fP, bz = az + (_p.z - az) * fP;
      t.bewege(R, ax, ay, az, bx, by, bz);
      this.punkte.bewege(t.von, t.bis, R, ax, ay, az, bx, by, bz);
    }
    this.alt.q.copy(_q); this.alt.p.copy(_p);
  }
}
const _bm = new THREE.Matrix4(), _im = new THREE.Matrix4(), _r3 = new THREE.Matrix4(), _p = new V(), _sk = new V(), _q = new Q(), _dq = new Q(), _tq = new Q();

// Punkte, die mit der Figur mitlaufen (Aufhängungen und Stützpunkte), auf der CPU mit ihren Hautgewichten gerechnet
class Punkte {
  constructor(figur) { this.figur = figur; this.n = 0; this.liste = []; this.knochen = []; this.platz = new Map(); this.fertig = false; }
  dazu(punkte) { const von = this.n; this.liste.push(...punkte); this.n += punkte.length; this.fertig = false; return von; }
  _baue() {
    const { satz, k } = this.figur, ein = this.liste.reduce((a, p) => a + p.g.length, 0);
    this.st = new Uint16Array(this.n + 1); this.kn = new Uint16Array(ein); this.w = new Float64Array(ein * 4); this.jetzt = new Float64Array(this.n * 3); this.vor = new Float64Array(this.n * 3);
    let e = 0;
    this.liste.forEach((p, i) => {
      for (const [n, w] of p.g) {
        if (!this.platz.has(n)) { this.platz.set(n, this.knochen.length); this.knochen.push(k[n]); }
        const q = satz.knochen[satz.index[n]].pos;
        this.kn[e] = this.platz.get(n); this.w[e * 4] = w * (p.ort[0] - q.x); this.w[e * 4 + 1] = w * (p.ort[1] - q.y); this.w[e * 4 + 2] = w * (p.ort[2] - q.z); this.w[e * 4 + 3] = w; e++;
      }
      this.st[i + 1] = e;
    });
    this.m = this.knochen.map(b => b.matrixWorld.elements); this.fertig = true;
  }
  lies(f) {
    if (!this.fertig) this._baue();
    const { st, kn, w, jetzt, m, n } = this;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0;
      for (let e = st[i]; e < st[i + 1]; e++) { const M = m[kn[e]], q = e * 4, a = w[q], b = w[q + 1], c = w[q + 2], g = w[q + 3]; x += M[0] * a + M[4] * b + M[8] * c + M[12] * g; y += M[1] * a + M[5] * b + M[9] * c + M[13] * g; z += M[2] * a + M[6] * b + M[10] * c + M[14] * g; }
      jetzt[i * 3] = x * f; jetzt[i * 3 + 1] = y * f; jetzt[i * 3 + 2] = z * f;
    }
  }
  merke() { this.vor.set(this.jetzt); }
  bewege(von, bis, R, ax, ay, az, bx, by, bz) { drehe(this.vor, von, bis, R, ax, ay, az, bx, by, bz); }
}
function drehe(X, von, bis, R, ax, ay, az, bx, by, bz) {
  for (let i = von * 3; i < bis * 3; i += 3) { const x = X[i] - ax, y = X[i + 1] - ay, z = X[i + 2] - az; X[i] = R[0] * x + R[4] * y + R[8] * z + bx; X[i + 1] = R[1] * x + R[5] * y + R[9] * z + by; X[i + 2] = R[2] * x + R[6] * y + R[10] * z + bz; }
}

// ---------------------------------------------------------------------- Tuch
class Tuch {
  constructor(plan, punkte) {
    Object.assign(this, { plan, art: plan.art, N: plan.N, S: plan.S, R: plan.R, namen: plan.namen, P: punkte });
    const N = plan.N; this.x = new Float64Array(N * 3); this.a = new Float64Array(N * 3); this.v = new Float64Array(N * 3); this.nor = new Float64Array(N * 3); this.kon = new Float64Array(N * 7);
    this.von = punkte.dazu(plan.punkte); this.bis = this.von + plan.punkte.length; this.nF = plan.fest.length + plan.sitz.length; this.knochen = plan.namen;
    const st = plan.stuetzen, n = st.length; this.nS = n; this.uv = new Float64Array(n * 2); this.zelle = new Int32Array(n); this.gew = new Float64Array(n * 4); this.nn = new Float64Array(n * 3); this.soll = new Float64Array(n);
    this.seite = Float64Array.from(st, s => s.seite); this.radius = Float64Array.from(st, s => s.r); this.tief = Float64Array.from(st, s => s.tief); this.luft = Float64Array.from(st, s => s.luft);
    this.kugel = Uint8Array.from(st, s => s.kugel ? 1 : 0);
    // Ruherahmen je Feld
    this.rahmen0 = new Float64Array(plan.R * plan.S * 9); this._rahmen(plan.ruhe, this.rahmen0); this.rahmen = new Float64Array(plan.R * plan.S * 9);
    this.kanten = null;
  }
  werte(ns) { return ns.werte[this.art]; }
  _haerten(w) {
    if (this.kanten && this.kantenFuer === w.stauchen + w.scheren * 100) return; this.kantenFuer = w.stauchen + w.scheren * 100;
    const k = this.plan.kanten, z = x => typeof x === 'string' ? w[x] : x;
    this.kanten = Int32Array.from(k.flatMap(e => [e[0] * 3, e[1] * 3])); this.kw = Float64Array.from(k.flatMap(e => [e[2], z(e[3]), z(e[4])]));
  }
  start() { this.ruhig(); this.a.set(this.x); this.v.fill(0); this.plan.stuetzen.forEach((s, i) => { this.uv[i * 2] = s.u; this.uv[i * 2 + 1] = s.v; }); }
  ruhig() { const o = this.von * 3; for (let i = 0; i < this.N * 3; i++) this.x[i] = this.P.jetzt[o + i]; }
  bremse(f) { for (let i = 0; i < this.v.length; i++) this.v[i] *= f; }
  bewege(R, ax, ay, az, bx, by, bz) { drehe(this.x, 0, this.N, R, ax, ay, az, bx, by, bz); drehe(this.v, 0, this.N, R, 0, 0, 0, 0, 0, 0); }

  schritt(h, t, ns, boe) {
    const { x, a, v, nor, S, N, P } = this, w = this.werte(ns), J = P.jetzt, A = P.vor, n3 = N * 3; this._haerten(w);
    this._normalen();
    // 1. Kräfte: Schwere, Luft (quer zum Tuch viel, längs wenig)
    const wx = ns.wind.x * boe, wy = ns.wind.y * boe, wz = ns.wind.z * boe, dl = 1 / (1 + w.luftLaengs * h), dd = Math.exp(-w.daempfung * h);
    a.set(x);
    for (let i = 0; i < S; i++) { const q = (this.von + i) * 3, k = i * 3; for (let c = 0; c < 3; c++) x[k + c] = A[q + c] + (J[q + c] - A[q + c]) * t; }
    for (let k = S * 3; k < n3; k += 3) {
      let vx = v[k] - wx, vy = v[k + 1] - wy, vz = v[k + 2] - wz; const nx = nor[k], ny = nor[k + 1], nz = nor[k + 2], vn = vx * nx + vy * ny + vz * nz, dn = 1 / (1 + w.luftQuer * Math.abs(vn) * h) * dl;
      vx = (vx - vn * nx) * dl + vn * nx * dn + wx; vy = (vy - vn * ny) * dl + vn * ny * dn + wy; vz = (vz - vn * nz) * dl + vn * nz * dn + wz;
      v[k] = vx; v[k + 1] = vy - w.schwere * h; v[k + 2] = vz;
      x[k] += v[k] * h; x[k + 1] += v[k + 1] * h; x[k + 2] += v[k + 2] * h;
    }
    // 2. Berührungen suchen (einmal je Teilschritt), dann Bedingungen lösen
    this._sitz(t, h, w); this._suche(t, w);
    for (let r = 0; r < 2; r++) { this._kanten(); this._biegen(w); this._stuetzen(t, -1); this._stuetzen(t, 1); }
    this._faden();
    // 3. Geschwindigkeit aus dem Weg, Reibung an Körper und Köcher, innere Dämpfung
    const ih = 1 / h, kon = this.kon;
    for (let i = 0, k = 0; i < N; i++, k += 3) {
      let vx = (x[k] - a[k]) * ih, vy = (x[k + 1] - a[k + 1]) * ih, vz = (x[k + 2] - a[k + 2]) * ih;
      const q = i * 7, m = kon[q + 3];
      if (m > 0) {                                                           // unelastisch: der Stoff prallt nicht ab, er geht höchstens so schnell weg wie der Körper schiebt
        const g = 1 / m, bx = kon[q] * g, by = kon[q + 1] * g, bz = kon[q + 2] * g, c = Math.min(1, m), f = c * w.reibung; let nx = kon[q + 4], ny = kon[q + 5], nz = kon[q + 6]; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
        const vn = (vx - bx) * nx + (vy - by) * ny + (vz - bz) * nz; if (vn > 0) { const e = vn * c; vx -= nx * e; vy -= ny * e; vz -= nz * e; }
        vx += (bx - vx) * f; vy += (by - vy) * f; vz += (bz - vz) * f;
      }
      const l = Math.sqrt(vx * vx + vy * vy + vz * vz), g = l > 12 ? 12 / l : 1; v[k] = vx * g; v[k + 1] = vy * g; v[k + 2] = vz * g;
    }
    this._glaetten(1 - Math.exp(-w.glaetten * h), dd);
  }
  _normalen() {
    const { x, nor, S, R } = this;
    for (let i = 0; i <= R; i++) for (let j = 0; j < S; j++) {
      const k = (i * S + j) * 3, l = j ? k - 3 : k, r = j < S - 1 ? k + 3 : k, o = i ? k - S * 3 : k, u = i < R ? k + S * 3 : k;
      const ax = x[r] - x[l], ay = x[r + 1] - x[l + 1], az = x[r + 2] - x[l + 2], bx = x[u] - x[o], by = x[u + 1] - x[o + 1], bz = x[u + 2] - x[o + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, g = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nor[k] = nx * g; nor[k + 1] = ny * g; nor[k + 2] = nz * g;
    }
  }
  _kanten() {
    const { x, kanten, kw, S } = this, s3 = S * 3;
    for (let e = 0, q = 0, m = kanten.length; e < m; e += 2, q += 3) {
      const a = kanten[e], b = kanten[e + 1], dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, c = l - kw[q];
      const g = c * (c > 0 ? kw[q + 1] : kw[q + 2]) / l, fa = a < s3, fb = b < s3; if (fa && fb) continue;
      const wa = fa ? 0 : fb ? 1 : 0.5, wb = fb ? 0 : fa ? 1 : 0.5;
      x[a] += dx * g * wa; x[a + 1] += dy * g * wa; x[a + 2] += dz * g * wa; x[b] -= dx * g * wb; x[b + 1] -= dy * g * wb; x[b + 2] -= dz * g * wb;
    }
  }
  // Biegesteife: längs gegen Knicken (Wolle fällt in großen Bögen), quer hin zur modellierten Wölbung
  _biegen(w) {
    const { x, nor, S, R } = this, s3 = S * 3, X = this.plan.ruhe;
    if (!this.woelb) { this.woelb = new Float64Array(this.N); for (let i = 0; i <= R; i++) for (let j = 1; j < S - 1; j++) { const k = i * S + j; this.woelb[k] = X[k * 3 + 2] - (X[k * 3 - 1] + X[k * 3 + 5]) / 2; } }
    for (let i = 1; i < R; i++) for (let j = 0; j < S; j++) {
      const k = (i * S + j) * 3, o = k - s3, u = k + s3; for (let c = 0; c < 3; c++) { const d = ((x[o + c] + x[u + c]) / 2 - x[k + c]) * w.biegenLang; x[k + c] += d; x[u + c] -= d * 0.5; if (i > 1) x[o + c] -= d * 0.5; }
    }
    for (let i = 1; i <= R; i++) for (let j = 1; j < S - 1; j++) {
      const k = (i * S + j) * 3, b = -this.woelb[i * S + j]; for (let c = 0; c < 3; c++) { const d = ((x[k - 3 + c] + x[k + 3 + c]) / 2 + nor[k + c] * b - x[k + c]) * w.biegenQuer; x[k + c] += d; x[k - 3 + c] -= d * 0.5; x[k + 3 + c] -= d * 0.5; }
    }
  }
  _sitz(t, h, w) {
    const { x, S, P } = this, J = P.jetzt, A = P.vor, n = this.plan.sitz.length; let o = (this.von + S) * 3;
    for (let i = 0; i < n; i++, o += 3) { const g = w.sitz[i / S | 0]; if (!g) break; const f = 1 - Math.exp(-g * h * (i % S && i % S < S - 1 ? 1 : 0.4)), k = (S + i) * 3; for (let c = 0; c < 3; c++) x[k + c] += (A[o + c] + (J[o + c] - A[o + c]) * t - x[k + c]) * f; }
  }
  _faden() {
    const { x, S, N } = this, F = this.plan.faden;
    for (let i = S; i < N; i++) { const k = i * 3, o = (i % S) * 3, dx = x[k] - x[o], dy = x[k + 1] - x[o + 1], dz = x[k + 2] - x[o + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz), m = F[i] * 1.005; if (l > m) { const g = m / l; x[k] = x[o] + dx * g; x[k + 1] = x[o + 1] + dy * g; x[k + 2] = x[o + 2] + dz * g; } }
  }
  _suche(t, w) {
    const { x, S, R, nS, uv, zelle, gew, nn, soll, P, plan } = this, J = P.jetzt, A = P.vor, f = flaeche, F = plan.F, B = plan.B, o0 = (this.von + this.nF) * 3;
    for (let i = 0; i < nS; i++) {
      const o = o0 + i * 3, px = A[o] + (J[o] - A[o]) * t, py = A[o + 1] + (J[o + 1] - A[o + 1]) * t, pz = A[o + 2] + (J[o + 2] - A[o + 2]) * t;
      zelle[i] = -1; if (!lot(x, S, R, px, py, pz, uv[i * 2], uv[i * 2 + 1], 1)) continue;
      uv[i * 2] = f.u; uv[i * 2 + 1] = f.v; if (!lot(x, S, R, px, py, pz, f.u, f.v, 1)) continue;
      const u = f.u, v = f.v; uv[i * 2] = u; uv[i * 2 + 1] = v;
      if (u < -0.12 || u > S - 0.88 || v < 0 || v > R + 0.12) continue;
      if (!lot(x, S, R, px, py, pz, klemme(u, 0, S - 1), klemme(v, 0, R), 0)) continue;
      const seite = this.seite[i], q = Math.round(klemme(v, 0, R) * F) * B + Math.round(klemme(u, 0, S - 1) * F);
      // Mindestabstand Netzfläche–Punkt: Stoffdicke dort + Luft, aber nie mehr als in der Ruhepose vorhanden
      const m = seite > 0 ? -plan.innen[q] + this.radius[i] + Math.min(w.abstand, this.luft[i]) : plan.aussen[q] + Math.min(w.abstand, this.luft[i]);
      const d = f.d * seite - m; if (d < -this.tief[i] || d > 0.05) continue;
      zelle[i] = (f.i * S + f.j) * 3; soll[i] = m; nn[i * 3] = f.nx * seite; nn[i * 3 + 1] = f.ny * seite; nn[i * 3 + 2] = f.nz * seite;
      const a = (1 - f.fu) * (1 - f.fv), b = f.fu * (1 - f.fv), c = (1 - f.fu) * f.fv, e = f.fu * f.fv; gew[i * 4] = a; gew[i * 4 + 1] = b; gew[i * 4 + 2] = c; gew[i * 4 + 3] = e;
    }
    this.kon.fill(0);
  }
  _stuetzen(t, seite) {
    const { x, S, nS, zelle, gew, nn, soll, P, kon } = this, J = P.jetzt, A = P.vor, o0 = (this.von + this.nF) * 3, s3 = S * 3;
    for (let i = 0; i < nS; i++) {
      const k = zelle[i]; if (k < 0 || this.seite[i] !== seite) continue;
      const o = o0 + i * 3, nx = nn[i * 3], ny = nn[i * 3 + 1], nz = nn[i * 3 + 2], g = i * 4, b = k + 3, c = k + s3, e = c + 3, wa = gew[g], wb = gew[g + 1], wc = gew[g + 2], we = gew[g + 3];
      const px = A[o] + (J[o] - A[o]) * t, py = A[o + 1] + (J[o + 1] - A[o + 1]) * t, pz = A[o + 2] + (J[o + 2] - A[o + 2]) * t;
      const d = (x[k] * wa + x[b] * wb + x[c] * wc + x[e] * we - px) * nx + (x[k + 1] * wa + x[b + 1] * wb + x[c + 1] * wc + x[e + 1] * we - py) * ny + (x[k + 2] * wa + x[b + 2] * wb + x[c + 2] * wc + x[e + 2] * we - pz) * nz - soll[i];
      if (d >= 0) continue;
      const oben = k < s3 ? 0.5 : 1, sw = (wa * wa + wb * wb) * oben + wc * wc + we * we, l = -d / sw * (seite > 0 ? 1 : 0.7);   // die Aufhängung gibt halb nach
      const la = l * wa * oben, lb = l * wb * oben; x[k] += nx * la; x[k + 1] += ny * la; x[k + 2] += nz * la; x[b] += nx * lb; x[b + 1] += ny * lb; x[b + 2] += nz * lb;
      x[c] += nx * l * wc; x[c + 1] += ny * l * wc; x[c + 2] += nz * l * wc; x[e] += nx * l * we; x[e + 1] += ny * l * we; x[e + 2] += nz * l * we;
      // Berührung für die Reibung merken: Geschwindigkeit des Stützpunkts (je Bild, geteilt durch dessen Dauer)
      const D = this.proBild, vx = (J[o] - A[o]) * D, vy = (J[o + 1] - A[o + 1]) * D, vz = (J[o + 2] - A[o + 2]) * D;
      for (let q = 0; q < 4; q++) { const n = ((q < 2 ? k : c) + (q & 1 ? 3 : 0)) / 3 * 7, m = gew[g + q]; kon[n] += vx * m; kon[n + 1] += vy * m; kon[n + 2] += vz * m; kon[n + 3] += m; kon[n + 4] += nx * m; kon[n + 5] += ny * m; kon[n + 6] += nz * m; }
    }
  }
  _glaetten(f, dd) {
    const { v, S, R } = this, s3 = S * 3;
    for (let i = 1; i <= R; i++) for (let j = 0; j < S; j++) {
      const k = (i * S + j) * 3; for (let c = 0; c < 3; c++) { let s = v[k - s3 + c], n = 1; if (i < R) { s += v[k + s3 + c]; n++; } if (j) { s += v[k - 3 + c]; n++; } if (j < S - 1) { s += v[k + 3 + c]; n++; } const q = v[k + c]; v[k + c] = (q + (s / n - q) * f) * (i > 0 ? dd : 1); }
    }
  }
  // Rahmen je Feld (Knochen): längs entlang der Spalte, quer aus den Nachbarspalten
  _rahmen(x, aus) {
    const { S, R } = this, s3 = S * 3;
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) {
      const k = (i * S + j) * 3, u = k + s3, l = j ? -3 : 0, r = j < S - 1 ? 3 : 0, o = (i * S + j) * 9;
      let dx = x[k] - x[u], dy = x[k + 1] - x[u + 1], dz = x[k + 2] - x[u + 2], g = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); dx *= g; dy *= g; dz *= g;
      let hx = x[k + r] - x[k + l] + x[u + r] - x[u + l], hy = x[k + r + 1] - x[k + l + 1] + x[u + r + 1] - x[u + l + 1], hz = x[k + r + 2] - x[k + l + 2] + x[u + r + 2] - x[u + l + 2];
      const p = hx * dx + hy * dy + hz * dz; hx -= p * dx; hy -= p * dy; hz -= p * dz; g = 1 / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1); hx *= g; hy *= g; hz *= g;
      aus[o] = hx; aus[o + 1] = hy; aus[o + 2] = hz; aus[o + 3] = dx; aus[o + 4] = dy; aus[o + 5] = dz; aus[o + 6] = hy * dz - hz * dy; aus[o + 7] = hz * dx - hx * dz; aus[o + 8] = hx * dy - hy * dx;
    }
  }
  stelle(figur, im, s) {
    this._rahmen(this.x, this.rahmen); const n = this.namen.length, F = this.rahmen, G = this.rahmen0;
    if (!this.b) this.b = this.namen.map(q => figur.k[q]);
    for (let i = 0; i < n; i++) knochenSetzen(this.b[i], F, G, i * 9, this.x, i * 3, im, s);
  }
}
// Knochenmatrix = Rahmen jetzt · Rahmen Ruhe⁻¹, Ort = Teilchen; im Raum von „innen“
const _w = new THREE.Matrix4();
function knochenSetzen(b, F, G, o, x, k, im, s) {
  const e = _w.elements;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) e[c * 4 + r] = (F[o + r] * G[o + c] + F[o + 3 + r] * G[o + 3 + c] + F[o + 6 + r] * G[o + 6 + c]) * s;
  e[3] = e[7] = e[11] = 0; e[15] = 1; e[12] = x[k] * s; e[13] = x[k + 1] * s; e[14] = x[k + 2] * s;
  b.matrixWorld.copy(_w); b.matrix.multiplyMatrices(im, _w); b.matrixWorldNeedsUpdate = true;
}

// ---------------------------------------------------------------------- Kurze Ketten (Busch, Zipfel)
class Kette {
  constructor(plan, punkte) {
    const n = plan.n; Object.assign(this, { plan, art: plan.art, n, N: n, namen: plan.namen, knochen: plan.namen, P: punkte });
    this.von = punkte.dazu(plan.punkte); this.bis = this.von + plan.punkte.length;
    this.x = plan.ruhe.map(() => new V()); this.a = plan.ruhe.map(() => new V()); this.v = plan.ruhe.map(() => new V());
    this.r = plan.ruhe.slice(1).map((p, i) => new V(...p).sub(new V(...plan.ruhe[i]))); this.l = this.r.map(q => q.length());
    this.eq = new Q(); this.eqAlt = new Q(); this.q = plan.namen.map(() => new Q());
  }
  werte(ns) { return ns.werte[this.art]; }
  _eltern() { _km.extractRotation(this.P.figur.k[this.plan.eltern].matrixWorld); this.eq.setFromRotationMatrix(_km); }
  ruhig() { this._eltern(); const J = this.P.jetzt, o = this.von * 3; this.x[0].set(J[o], J[o + 1], J[o + 2]); for (let i = 1; i < this.n; i++) { this.x[i].copy(this.r[i - 1]).applyQuaternion(this.eq).add(this.x[i - 1]); this.q[i - 1].copy(this.eq); } }
  start() { this.ruhig(); this.eqAlt.copy(this.eq); this.v.forEach(v => v.set(0, 0, 0)); this.a.forEach((a, i) => a.copy(this.x[i])); }
  bremse(f) { for (const v of this.v) v.multiplyScalar(f); }
  bewege(R, ax, ay, az, bx, by, bz) {
    _km.fromArray(R); for (let i = 0; i < this.n; i++) { const x = this.x[i]; x.set(x.x - ax, x.y - ay, x.z - az).applyMatrix4(_km); x.set(x.x + bx, x.y + by, x.z + bz); this.v[i].applyMatrix4(_km); }
    _kq.setFromRotationMatrix(_km); this.eqAlt.premultiply(_kq); this.neuEltern = true;
  }
  schritt(h, t, ns, boe) {
    const w = this.werte(ns), J = this.P.jetzt, A = this.P.vor, o = this.von * 3, x = this.x, wh = w.omega * h, kf = wh * wh / (1 + wh * wh + 2 * w.daempfung * wh);
    if (this.neuEltern) { this._eltern(); this.neuEltern = false; }
    this.a[0].copy(x[0]); x[0].set(A[o] + (J[o] - A[o]) * t, A[o + 1] + (J[o + 1] - A[o + 1]) * t, A[o + 2] + (J[o + 2] - A[o + 2]) * t); this.v[0].copy(x[0]).sub(this.a[0]).multiplyScalar(1 / h);
    _kq.copy(this.eqAlt).slerp(this.eq, t); if (t >= 1) this.eqAlt.copy(this.eq);
    const dv = Math.exp(-2 * w.daempfung * w.omega * h), dl = Math.exp(-w.luft * h);
    for (let i = 1; i < this.n; i++) {
      const p = x[i], v = this.v[i], l = this.l[i - 1]; this.a[i].copy(p);
      _kv.copy(ns.wind).multiplyScalar(boe); v.sub(_kv).multiplyScalar(dl).add(_kv);
      v.sub(this.v[i - 1]).multiplyScalar(dv).add(this.v[i - 1]); v.y -= w.schwere * h; p.addScaledVector(v, h);
      _kz.copy(this.r[i - 1]).applyQuaternion(_kq);                           // Ruherichtung an der Elternstrecke
      _kv.copy(x[i - 1]).add(_kz).sub(p); p.addScaledVector(_kv, kf);
      _kv.copy(p).sub(x[i - 1]).normalize(); _kz.normalize();
      const c = klemme(_kv.dot(_kz), -1, 1), g = w.grenze * Math.PI / 180; _kr.setFromUnitVectors(_kz, _kv);
      if (Math.acos(c) > g) { _kr.slerp(EINS, 1 - g / Math.acos(c)); _kv.copy(_kz).applyQuaternion(_kr); }
      p.copy(x[i - 1]).addScaledVector(_kv, l); v.copy(p).sub(this.a[i]).multiplyScalar(1 / h); if (v.lengthSq() > 144) v.setLength(12);
      _kq.premultiply(_kr); this.q[i - 1].copy(_kq);
    }
  }
  stelle(figur, im, s) {
    for (let i = 0; i < this.namen.length; i++) { const b = figur.k[this.namen[i]]; _kv.copy(this.x[i]).multiplyScalar(s); _kz.setScalar(s); b.matrixWorld.compose(_kv, this.q[i], _kz); b.matrix.multiplyMatrices(im, b.matrixWorld); b.matrixWorldNeedsUpdate = true; }
  }
}

// ---------------------------------------------------------------------- Bart (Zwerg)
// Säule der Armbrust als dicke Strecke im Rahmen der Waffe (Ursprung Nuss); Unterarme als Kugelstrecken Ellbogen → Hand
const SAEULE = { von: new V(0, -0.028, -0.300), bis: new V(0, -0.028, 0.335), r: 0.033 }, UNTERARM = 0.046;
class Bart {
  constructor(plan, punkte) {
    Object.assign(this, { plan, art: 'bart', namen: plan.namen, knochen: plan.namen, P: punkte, N: plan.straenge.length * 4 });
    this.von = punkte.dazu(plan.punkte); this.bis = this.von + plan.punkte.length; this.eq = new Q(); this.eqAlt = new Q();
    this.s = plan.straenge.map(S => ({ S, x: S.ruhe.map(() => new V()), a: S.ruhe.map(() => new V()), v: S.ruhe.map(() => new V()), rel: S.ruhe.map(p => p.clone().sub(S.ruhe[0])), l: S.ruhe.slice(1).map((p, i) => p.distanceTo(S.ruhe[i])), q: [new Q(), new Q(), new Q()] }));
    const m = this.s.find(s => s.S.name === 'mitte'); this.paare = m ? this.s.filter(s => s !== m).map(s => ({ a: m, b: s, l: s.S.ruhe.map((p, i) => p.distanceTo(m.S.ruhe[i])) })) : [];
    this.strecken = [];
  }
  werte(ns) { return ns.werte.bart; }
  _eltern() { _km.extractRotation(this.P.figur.k.kopf.matrixWorld); this.eq.setFromRotationMatrix(_km); }
  _anker(s, k, t) { const J = this.P.jetzt, A = this.P.vor, o = (this.von + k) * 3; s.x[0].set(A[o] + (J[o] - A[o]) * t, A[o + 1] + (J[o + 1] - A[o + 1]) * t, A[o + 2] + (J[o + 2] - A[o + 2]) * t); }
  ruhig() { this._eltern(); const J = this.P.jetzt; this.s.forEach((s, k) => { const o = (this.von + k) * 3; s.x[0].set(J[o], J[o + 1], J[o + 2]); for (let i = 1; i < 4; i++) s.x[i].copy(s.rel[i]).applyQuaternion(this.eq).add(s.x[0]); for (const q of s.q) q.copy(this.eq); }); }
  start() { this.ruhig(); this.eqAlt.copy(this.eq); for (const s of this.s) for (let i = 0; i < 4; i++) { s.v[i].set(0, 0, 0); s.a[i].copy(s.x[i]); } }
  bremse(f) { for (const s of this.s) for (const v of s.v) v.multiplyScalar(f); }
  bewege(R, ax, ay, az, bx, by, bz) {
    _km.fromArray(R); for (const s of this.s) for (let i = 0; i < 4; i++) { const x = s.x[i]; x.set(x.x - ax, x.y - ay, x.z - az).applyMatrix4(_km); x.set(x.x + bx, x.y + by, x.z + bz); s.v[i].applyMatrix4(_km); }
    _kq.setFromRotationMatrix(_km); this.eqAlt.premultiply(_kq); this.neuEltern = true;
  }
  // Lage von Rumpf, Waffe und Unterarmen einmal je Bild (Weltmaß geteilt durch die Figurgröße)
  _umgebung(ns) {
    const k = this.P.figur.k, f = 1 / ns.s; this.rumpf ||= ['brust', 'rumpf', 'becken'].map(n => ({ b: k[n], p: this.P.figur.satz.knochen[this.P.figur.satz.index[n]].pos, q: new Q(), i: new Q(), o: new V() }));
    for (const r of this.rumpf) { r.b.matrixWorld.decompose(r.o, r.q, _kz); r.o.multiplyScalar(f); r.i.copy(r.q).invert(); }
    const l = this.strecken; l.length = 0; const w = k.armbrust;
    if (w) l.push({ a: SAEULE.von.clone().applyMatrix4(w.matrixWorld).multiplyScalar(f), b: SAEULE.bis.clone().applyMatrix4(w.matrixWorld).multiplyScalar(f), r: SAEULE.r });
    for (const s of ['l', 'r']) l.push({ a: new V().setFromMatrixPosition(k['unterarm_' + s].matrixWorld).multiplyScalar(f), b: new V().setFromMatrixPosition(k['hand_' + s].matrixWorld).multiplyScalar(f), r: UNTERARM });
    for (const e of l) { e.d = e.b.clone().sub(e.a); e.l2 = e.d.lengthSq(); }
  }
  _schiebe(s, q, n, d) { const a = q.i ? 1 - q.u : 0, b = q.u, g = d / (a * a + b * b); if (a) s.x[q.i].addScaledVector(n, g * a); s.x[q.i + 1].addScaledVector(n, g * b); }
  _stoss(s, weichheit) {
    for (const q of s.S.proben) {
      for (const e of this.strecken) {                                      // Säule, Unterarme
        _kv.copy(s.x[q.i]).lerp(s.x[q.i + 1], q.u); _kz.copy(_kv).sub(e.a); const u = klemme(_kz.dot(e.d) / e.l2); _kz.addScaledVector(e.d, -u); const d = _kz.length(), m = e.r + q.breit * weichheit; if (d < m && d > 1e-5) this._schiebe(s, q, _kz.multiplyScalar(1 / d), m - d);
      }
      // Vorderseite von Brust, Bauch, Gürtel: zurück in die Ruhelage rechnen (Anteile wie bei der Haut) und dort gegen das Höhenfeld prüfen
      _kv.copy(s.x[q.i]).lerp(s.x[q.i + 1], q.u); const T = this.plan, R = this.rumpf, p = i => _kz.copy(_kv).sub(R[i].o).applyQuaternion(R[i].i).add(R[i].p);
      p(0); const w1 = weich(T.yBrust - 0.09, T.yBrust + 0.09, _kz.y); let x = _kz.x * w1, y = _kz.y * w1, z = _kz.z * w1;
      if (w1 < 1) { p(1); const w2 = weich(T.yRumpf - 0.075, T.yRumpf + 0.075, _kz.y) * (1 - w1), w3 = 1 - w1 - w2; x += _kz.x * w2; y += _kz.y * w2; z += _kz.z * w2; if (w3 > 0) { p(2); x += _kz.x * w3; y += _kz.y * w3; z += _kz.z * w3; } }
      if (Math.abs(x) > FELD.b || z < -0.05) continue; feldWert(T, x, y, _fw); const n = Math.sqrt(1 + _fw.gx * _fw.gx + _fw.gy * _fw.gy), d = (_fw.z + q.soll - z) / n;
      if (d > 0) this._schiebe(s, q, _kz.set(-_fw.gx / n, -_fw.gy / n, 1 / n).applyQuaternion(R[y > T.yBrust ? 0 : y > T.yRumpf ? 1 : 2].q), d);
    }
  }
  schritt(h, t, ns, boe) {
    const w = this.werte(ns), dl = Math.exp(-w.luft * h); if (this.neuEltern) { this._eltern(); this.neuEltern = false; } if (this.bild !== ns.bild) { this.bild = ns.bild; this._umgebung(ns); }
    _kq.copy(this.eqAlt).slerp(this.eq, t); if (t >= 1) this.eqAlt.copy(this.eq); _kr.copy(_kq);
    this.s.forEach((s, k) => {
      s.a[0].copy(s.x[0]); this._anker(s, k, t); s.v[0].copy(s.x[0]).sub(s.a[0]).multiplyScalar(1 / h);
      for (let i = 1; i < 4; i++) {
        const p = s.x[i], v = s.v[i], o = w.omega[i - 1], wh = o * h, kf = wh * wh / (1 + wh * wh + 2 * w.daempfung * wh), dv = Math.exp(-2 * w.daempfung * o * h); s.a[i].copy(p);
        _kv.copy(ns.wind).multiplyScalar(boe * 0.5); v.sub(_kv).multiplyScalar(dl).add(_kv); v.sub(s.v[0]).multiplyScalar(dv).add(s.v[0]); v.y -= w.schwere * h; p.addScaledVector(v, h);
        _kz.copy(s.rel[i]).applyQuaternion(_kr).add(s.x[0]).sub(p); p.addScaledVector(_kz, kf);
      }
    });
    for (let r = 0; r < 3; r++) {
      for (const s of this.s) for (let i = 1; i < 4; i++) { _kv.copy(s.x[i]).sub(s.x[i - 1]); const l = _kv.length() || 1e-6, c = (l - s.l[i - 1]) / l, f = i === 1 ? 0 : 0.35; if (f) s.x[i - 1].addScaledVector(_kv, c * f); s.x[i].addScaledVector(_kv, -c * (1 - f)); }
      for (const { a, b, l } of this.paare) for (let i = 1; i < 4; i++) { _kv.copy(b.x[i]).sub(a.x[i]); const d = _kv.length() || 1e-6, c = (d - l[i]) / d * 0.5 * (d < l[i] ? 0.8 : w.quer); a.x[i].addScaledVector(_kv, c); b.x[i].addScaledVector(_kv, -c); }
      for (const s of this.s) this._stoss(s, w.weich);
    }
    const ih = 1 / h; for (const s of this.s) { for (let i = 1; i < 4; i++) { const v = s.v[i]; v.copy(s.x[i]).sub(s.a[i]).multiplyScalar(ih); if (v.lengthSq() > 64) v.setLength(8); } }
  }
  stelle(figur, im, s) {
    _km.extractRotation(figur.k.kopf.matrixWorld); this.eq.setFromRotationMatrix(_km);
    for (const S of this.s) {
      _kq.copy(this.eq); for (let i = 0; i < 3; i++) {
        _kz.copy(S.rel[i + 1]).sub(S.rel[i]).applyQuaternion(_kq).normalize(); _kv.copy(S.x[i + 1]).sub(S.x[i]).normalize(); _kr.setFromUnitVectors(_kz, _kv); _kq.premultiply(_kr); S.q[i].copy(_kq);
        const b = figur.k[S.S.namen[i]]; _kv.copy(S.x[i]).multiplyScalar(s); _kz.setScalar(s); b.matrixWorld.compose(_kv, S.q[i], _kz); b.matrix.multiplyMatrices(im, b.matrixWorld); b.matrixWorldNeedsUpdate = true;
      }
    }
  }
}
const _km = new THREE.Matrix4(), _kq = new Q(), _kr = new Q(), _kv = new V(), _kz = new V(), EINS = new Q();
