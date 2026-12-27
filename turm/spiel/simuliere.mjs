// Grenzwacht – Simulation ganzer Partien ohne Browser. Spielt die echte logik.js mit den Zahlen aus werte.js und dem Weg aus karte.js.
//
//   node simuliere.mjs              alles: Prüfungen, Plätze, Spielweisen (je 300 Partien)
//   node simuliere.mjs 500          500 Partien je Spielweise         node simuliere.mjs 300 sinnvoll,geizig   nur diese Spielweisen
//   node simuliere.mjs plaetze      Weglänge in Reichweite je Platz   node simuliere.mjs pruefe                nur die Prüfungen
//   node simuliere.mjs text 7       Statistiktext einer Partie „sinnvoll“ mit Saat 7
//
// Nachgebildet nach kern.js: Vorrücken auf Bahnen, vier Schlagplätze am Tor und Warteplätze dahinter, Schützen mit Schwenken, Spannen,
// totem Winkel (43° nach unten) und Flugzeit, Pfeile auf schon Gefallene (verloren), Pfeilhagel mit Ankündigung und begrenzten Treffern je Gegner.
// Vereinfacht: Jeder gezielte Pfeil trifft (in kern.js: 0 daneben), Schwenken und Hagel sind geschätzt und geeicht.
import { WERTE } from './werte.js';
import { erzeugeLogik } from './logik.js';
import { WEG_LAENGE, TOR, PLAETZE, wegPunkt, wegHoehe } from './karte.js';

// Zwei Werte sind am echten Kern geeicht (27.12., 44 ganze Partien in kern.js): Drehen, Zielwechsel und Halten verlängern den Takt um etwa 9 %, ein Hagel landet rund 11 Treffer
const VERZUG = 1.09, HAGEL_JE = 5.6, HAGEL_ALLE = 34;
const START = 0.6, SICHTBAR = 2, BRUELLORT = [17, 20], PFEIL = 17, LOS = 1.22 / 2.8, AUFLEGEN = 2.58 / 2.8, SCHLAG = 1.32, SCHLAG_TREFFER = 0.7, BRUELL = 1.9, HAGEL_VORLAUF = 0.7, DT = 0.05;
const BOGEN = 0.76, BRUST = 0.5, winkel = a => Math.atan2(Math.sin(a), Math.cos(a)), klemme = (v, a, b) => v < a ? a : v > b ? b : v;
const TORPLAETZE = [-0.72, -0.24, 0.24, 0.72].map(q => ({ quer: q, zurueck: 0 })).concat([0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(r => [-0.6, 0, 0.6].map(q => ({ quer: q + (r % 2 ? 0.28 : -0.1), zurueck: 0.85 + r * 0.72 }))));
export function wuerfel(saat) { let s = (saat * 7919 + 13) | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ================= Spielweisen: was der Spieler tut ================= */
// kauf(L, z, waehrend): einen Kauf versuchen, true = gekauft · hagel: null oder { ab: so viele Gegner im Kreis, zoegern: Sekunden } · warten: Pause bis zum Start
const moeglich = L => [0, 1, 2, 3].filter(p => L.bezahlbar(p)), frei = L => L.zustand.plaetze.flatMap((s, p) => s ? [] : [p]);
const gewichtet = (l, g, z) => { let r = z() * l.reduce((s, p) => s + g(p), 0); for (const p of l) { r -= g(p); if (r <= 0) return p; } return l[l.length - 1]; };
const tuKauf = (L, p) => L.zustand.plaetze[p] ? L.verbessere(p) : L.kaufe(p);
const HAGEL = { ab: 3, zoegern: [0.6, 2.5] };
export const SPIELWEISEN = {
  // Kein Ausbau, kein Hagel: misst, wie weit der Startschütze allein kommt
  start: { titel: 'Nur Startschütze, ohne Hagel', kauf: () => false, hagel: null, warten: [2, 6] },
  ohne: { titel: 'Ohne Ausbau, mit Hagel', kauf: () => false, hagel: HAGEL, warten: [2, 6] },
  // Ein normaler Spieler: kauft, was gerade geht, mischt neue Plätze und Verbesserungen, überlegt kurz, nutzt den Hagel auf Gruppen
  sinnvoll: { titel: 'Sinnvoller Ausbau', kauf: (L, z) => { const m = moeglich(L); if (!m.length) return false; return tuKauf(L, gewichtet(m, p => !L.zustand.plaetze[p] ? 3 : [2, 2, 1, 1][p], z)); }, hagel: HAGEL, warten: [5, 15] },
  // Geübt: erst alle Plätze, dann immer den Schützen mit der günstigsten Verbesserung, Torwacht und Kehre bevorzugt
  geuebt: { titel: 'Geübt (gleichmäßig)', kauf: L => { const f = frei(L), pr = p => L.preis(p) * [0.8, 0.8, 1, 1][p]; if (f.length) { const p = f.includes(1) ? 1 : f.includes(3) ? 3 : f[0]; return L.bezahlbar(p) && tuKauf(L, p); } const p = [0, 1, 2, 3].filter(p => L.preis(p) !== null).sort((a, b) => pr(a) - pr(b))[0]; return p !== undefined && L.bezahlbar(p) && tuKauf(L, p); }, hagel: HAGEL, warten: [5, 12] },
  plaetze: { titel: 'Nur neue Plätze', kauf: L => { const f = frei(L); return f.length > 0 && tuKauf(L, f.includes(1) ? 1 : f[0]); }, hagel: HAGEL, warten: [3, 10] },
  einer: { titel: 'Alles auf P1', kauf: L => L.verbessere(0), hagel: HAGEL, warten: [3, 10] },
  kehre: { titel: 'Alles auf P2 (Kehre)', kauf: L => L.zustand.plaetze[1] ? L.verbessere(1) : L.kaufe(1), hagel: HAGEL, warten: [3, 10] },
  // Unaufmerksam: kauft nur jede zweite Pause etwas, vergisst den Hagel oft
  lasch: { titel: 'Unaufmerksam', kauf: (L, z) => { const m = moeglich(L); return m.length > 0 && z() < 0.45 && tuKauf(L, m[Math.floor(z() * m.length)]); }, hagel: { ab: 5, zoegern: [3, 12] }, warten: [3, 10], einmal: true },
};

// Der Spieler als Uhrwerk: kauft, startet Wellen und ruft den Hagel. Läuft auch im Browser gegen den echten Kern (Abgleich mit der Simulation).
// gegner() → { s, x, z, ist, leben, boss } der lebenden Gegner · hagel(ziel, [dx, dz]) → true, wenn er ausgelöst wurde
export function erzeugeSpieler({ L, weise, z, gegner, hagel, werte = WERTE }) {
  const Sp = SPIELWEISEN[weise], S = L.zustand, zw = ([a, b]) => a + (b - a) * z(); let warte = zw(Sp.warten), kaufUhr = 1, hagelUhr = 0;
  L.auf('welleEnde', () => { warte = zw(Sp.warten); kaufUhr = zw([1, 3]); });
  return { schritt(dt) {
    if (S.phase !== 'pause' && S.phase !== 'welle') return;
    kaufUhr -= dt; if (kaufUhr <= 0) { kaufUhr = S.phase === 'pause' ? (Sp.einmal ? 99 : zw([0.6, 1.6])) : zw([3, 7]); Sp.kauf(L, z); }
    if (S.phase === 'pause') { warte -= dt; if (warte <= 0) { while (!Sp.einmal && Sp.kauf(L, z)); L.starteWelle(); hagelUhr = 0; } return; }
    if (!Sp.hagel || S.hagel.rest > 0) { hagelUhr = 0; return; }
    const da = [...gegner()]; let b = null, n = Sp.hagel.ab - 0.5;
    for (const g of da) { if (g.s < 14) continue; let k = 0; for (const h of da) if (Math.hypot(h.x - g.x, h.z - g.z) < S.hagel.radius) k += h.boss || h.leben > 2.5 * werte.basisLeben ? 1.6 : 1; if (k > n) { n = k; b = g; } }
    if (!b) { hagelUhr = 0; return; } if (hagelUhr <= 0) hagelUhr = zw(Sp.hagel.zoegern); hagelUhr -= dt; if (hagelUhr <= 0) { hagel(b, [(z() - 0.5) * 0.8, (z() - 0.5) * 0.8]); hagelUhr = 0; }
  } };
}

/* ================= Eine Partie ================= */
export function partie({ saat = 1, weise = 'sinnvoll', werte = WERTE, bisWelle = 0, speicher = null, L = null, rueckfaelle = 0, endlos = false } = {}) {
  const Sp = SPIELWEISEN[weise], z = wuerfel(saat + 5000), zw = ([a, b]) => a + (b - a) * z(); L ??= erzeugeLogik({ werte, zufall: wuerfel(saat), speicher });
  const S = L.zustand, gegner = new Map(), plaetze = TORPLAETZE.map(p => ({ ...p, wer: null })), pfeile = [], regen = [], _w = {};
  const schuetzen = PLAETZE.map((p, i) => ({ i, x: p.x, z: p.z, y: p.hoehe, gier: Math.PI, phase: -1, ziel: null, bereit: 0 }));
  let zeit = 0, hoechstens = 0, letzterRuf = -9; const treffer = { gesamt: 0, verloren: 0 }, spur = [];
  L.auf('gegner', e => { const g = { ...e, max: e.leben, s: START, ist: e.tempo, querSoll: e.quer, bruell: 0, rufe: [], platz: null, unterwegs: 0, schlag: -1, x: 0, z: 0, y: 0 }; if (e.bruellt) { g.rufe.push(START + 0.8, 18.5); letzterRuf = zeit; } else if (zeit - letzterRuf > 9) { letzterRuf = zeit; g.rufe.push(z() < 0.3 ? START + 0.8 : zw(BRUELLORT)); } ort(g); gegner.set(e.id, g); });
  L.auf('tot', e => { const g = gegner.get(e.id); if (g?.platz) g.platz.wer = null; gegner.delete(e.id); });
  L.auf('neu', () => { gegner.clear(); pfeile.length = 0; for (const p of plaetze) p.wer = null; });
  function ort(g) { wegPunkt(g.s, g.quer, _w); g.x = _w.x; g.z = _w.z; g.dx = _w.dx; g.dz = _w.dz; g.y = wegHoehe(g.s); }
  // Darf der Schütze auf diesen Gegner? Reichweite waagerecht, toter Winkel unter 43°
  const weit = (sch, g) => Math.hypot(g.x - sch.x, g.z - sch.z), sieht = (sch, g, r) => { const w = weit(sch, g); return w <= r && (sch.y + BOGEN - g.y - BRUST * g.groesse) <= w * 0.9325; };
  function waehle(sch, W) {
    let b = null, n = -Infinity;
    for (const g of gegner.values()) { if (g.unterwegs >= g.leben || g.s < SICHTBAR || !sieht(sch, g, W.reichweite)) continue; const dreh = Math.abs(winkel(Math.atan2(g.x - sch.x, g.z - sch.z) - sch.gier)) * 1.2, w = W.zielwahl === 'erster' ? g.s - dreh : W.zielwahl === 'staerkster' ? g.leben + g.s * 0.05 - dreh * 0.2 : W.zielwahl === 'schwaechster' ? -g.leben + g.s * 0.05 - dreh * 0.2 : -weit(sch, g) * 2 - dreh * 0.5; if (w > n) { n = w; b = g; } }
    return b;
  }
  function regne(b, streu) { // Hagel auf Gegner b: vorgehalten wie in kern.js, der Finger trifft nicht ganz genau
    if (!L.hagel()) return false; const s = Math.min(b.s + b.ist * 1.4, b.platz ? WEG_LAENGE - 0.3 - b.platz.zurueck : WEG_LAENGE - 1); wegPunkt(s, 0, _w); const x = _w.x + streu[0], zz = _w.z + streu[1];
    let gleich = 0; for (const g of gegner.values()) if (Math.hypot(g.x - b.x, g.z - b.z) < S.hagel.radius) gleich++; const je = Math.min(HAGEL_JE, HAGEL_ALLE / Math.max(1, gleich));
    for (let i = 0; i < 6; i++) regen.push({ t: HAGEL_VORLAUF + S.hagel.regen * (i + 0.5) / 6, x, z: zz, n: i < Math.floor(je) ? 99 : Math.round(gleich * (je % 1)) }); return true;
  }
  const spieler = erzeugeSpieler({ L, weise, z, gegner: () => gegner.values(), hagel: regne, werte });
  function schritt(dt) {
    zeit += dt; L.update(dt); hoechstens = Math.max(hoechstens, gegner.size);
    // Gegner
    for (const g of gegner.values()) {
      if (g.bruell > 0) { g.bruell -= dt; continue; } if (g.s >= g.rufe[0]) { g.rufe.shift(); g.bruell = BRUELL + 0.2; g.ist = 0; continue; }
      if (!g.platz && g.s > WEG_LAENGE - 10) { let b = null; for (const p of plaetze) if (!p.wer && (!b || p.zurueck * 3 + Math.abs(p.quer - g.quer) < b.zurueck * 3 + Math.abs(b.quer - g.quer))) b = p; if (b) { b.wer = g; g.platz = b; } }
      if (g.platz) { if (g.platz.zurueck) for (const p of plaetze) if (!p.wer && p.zurueck < g.platz.zurueck - 0.3 && Math.abs(p.quer - g.quer) < 0.75) { g.platz.wer = null; p.wer = g; g.platz = p; g.schlag = -1; break; } g.querSoll = g.platz.quer; }
      const ende = WEG_LAENGE + 0.25 - 0.55 * g.groesse - (g.platz ? g.platz.zurueck : 7.4), rest = ende - g.s; wegPunkt(g.s, g.quer, _w);
      // Abstand halten und ausweichen: Wer hinter einem Langsamen oder Brüllenden läuft, wird aufgehalten, so entstehen Trauben
      let soll = Math.min(g.tempo, 0.35 + rest * 3.2); for (const o of gegner.values()) { if (o === g) continue; const ds = o.s - g.s, dick = (g.groesse + o.groesse) / 2; if (ds <= 0 || ds > (o.ist < 0.4 ? 1.9 : 0.75 * dick) || Math.abs(o.quer - g.quer) >= 0.36 * dick) continue; if (ds < 0.75 * dick) soll = Math.min(soll, o.ist * (0.55 + 0.6 * ds)); if (!g.platz) { const seite = (g.quer >= o.quer ? 0.4 : -0.4) * dick, q = o.quer + seite; g.querSoll = klemme(Math.abs(q) > 0.64 ? o.quer - seite : q, -0.64, 0.64); } }
      if (rest > 0.03) { g.ist += klemme(soll - g.ist, -5 * dt, 3.5 * dt); if (g.ist > 0) g.quer += klemme(g.querSoll - g.quer, -0.4 * dt, 0.4 * dt); g.s = Math.min(ende, g.s + g.ist * dt / _w.dehnung); ort(g); }
      else { g.ist = 0; ort(g); if (g.platz && !g.platz.zurueck) { if (g.schlag < 0) g.schlag = SCHLAG_TREFFER; g.schlag -= dt; if (g.schlag <= 0) { g.schlag += SCHLAG; if (g.schlag < 0) g.schlag = 0.01; L.torSchlag(g.id); if (S.phase !== 'welle') return; } } }
    }
    // Pfeile in der Luft
    for (let i = pfeile.length - 1; i >= 0; i--) { const p = pfeile[i]; if ((p.t -= dt) > 0) continue; pfeile.splice(i, 1); p.g.unterwegs = Math.max(0, p.g.unterwegs - p.s.schaden); treffer.gesamt++; if (gegner.has(p.g.id)) p.g.leben = L.schaden(p.g.id, p.s.schaden, p.s); else treffer.verloren++; }
    for (let i = regen.length - 1; i >= 0; i--) { const r = regen[i]; if ((r.t -= dt) > 0) continue; regen.splice(i, 1); let n = 0; const hier = [...gegner.values()].filter(g => Math.hypot(g.x - r.x, g.z - r.z) < S.hagel.radius); for (const g of hier) if (n < r.n && z() < 0.93) { n++; g.leben = L.schaden(g.id, S.hagel.schaden, { quelle: 'hagel' }); } }
    // Schützen
    for (const sch of schuetzen) {
      if (!S.plaetze[sch.i]) continue; if (sch.phase < 0 && !gegner.size) { sch.bereit = 0; continue; } const W = L.schuetze(sch.i);
      if (sch.ziel && !gegner.has(sch.ziel.id)) { sch.ziel = null; if (sch.phase >= 0 && sch.phase < LOS) { sch.ziel = waehle(sch, W); if (!sch.ziel) { sch.phase = -1; sch.bereit = 0.5; } } }
      if (sch.phase < 0) { if (!sch.ziel) sch.ziel = waehle(sch, W); if (!sch.ziel) { sch.bereit = Math.max(sch.bereit, 0.3); continue; } }
      let genau = true; if (sch.ziel) { const d = winkel(Math.atan2(sch.ziel.x - sch.x, sch.ziel.z - sch.z) - sch.gier); if (Math.abs(d) > 0.3) sch.gier += klemme(d, -2.6 * dt, 2.6 * dt); genau = Math.abs(d) < 0.7; }
      if (sch.phase < 0) { sch.bereit -= dt; if (sch.bereit <= 0 && genau) sch.phase = 0; continue; }
      const vor = sch.phase; let nach = vor + dt / (W.takt * VERZUG);
      if (vor < LOS && nach >= LOS) {
        if (!genau) nach = LOS - 0.001; else if (sch.ziel) { const g = sch.ziel, s = L.schuss(sch.i), w = weit(sch, g); g.unterwegs += s.schaden; pfeile.push({ g, s, t: Math.hypot(w, sch.y + BOGEN - g.y) / PFEIL * 1.04 }); }
      }
      if (vor < AUFLEGEN && nach >= AUFLEGEN) { sch.ziel = waehle(sch, W); if (!sch.ziel) { sch.phase = -1; sch.bereit = 0.3; continue; } }
      sch.phase = nach >= 1 ? nach - 1 : nach;
    }
    spieler.schritt(dt);
  }
  const weiter = () => { if (S.phase === 'niederlage' && rueckfaelle > 0) { rueckfaelle--; return L.zurueckfallen(); } return endlos && S.phase === 'sieg' ? L.endlos() : S.phase !== 'sieg' && S.phase !== 'niederlage'; };
  while (weiter() && zeit < 7200 && !(bisWelle && S.phase === 'pause' && S.welle > bisWelle)) { schritt(DT); if (bisWelle < 0) break; }
  return { L, sieg: S.phase === 'sieg', welle: S.welle, zeit: S.statistik.zeit, tor: S.torLeben / S.torMax, hoechstens, treffer, spur, statistik: S.statistik, plaetze: S.plaetze };
}

/* ================= Auswertung ================= */
const mittel = l => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), pz = v => (v * 100).toFixed(v > 0.995 || v < 0.005 ? 0 : 0) + ' %', minuten = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60) % 60).padStart(2, '0')}`;
const anteil = (l, q) => l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] : NaN;
export function reihe(weise, n, werte = WERTE) {
  const e = []; for (let i = 0; i < n; i++) e.push(partie({ saat: i + 1, weise, werte })); const siege = e.filter(p => p.sieg), aus = e.filter(p => !p.sieg), letzte = Array(11).fill(0); for (const p of aus) letzte[p.welle]++;
  const bis = w => e.filter(p => p.sieg || p.welle > w).length / n;
  return { weise, n, bis3: bis(3), sieg: siege.length / n, ende: anteil(aus.map(p => p.welle), 0.5), letzte, zeit: mittel(siege.map(p => p.zeit)), zeitAlle: mittel(e.map(p => p.zeit)), tor: mittel(siege.map(p => p.tor)), hoechstens: Math.max(...e.map(p => p.hoechstens)), verloren: mittel(e.map(p => p.treffer.verloren / Math.max(1, p.treffer.gesamt))), partien: e };
}
function tabelle(n, weisen) {
  console.log(`\nSpielweisen, je ${n} Partien (Tempo 1; Welle 1–10)\n${'Spielweise'.padEnd(30)} W1–3 ok  Sieg   Ende (Median)  verloren in Welle 1…10                     Dauer Sieg  Tor beim Sieg  Pfeile verloren  höchstens`);
  const aus = []; for (const w of weisen) { const r = reihe(w, n); aus.push(r); console.log(`${SPIELWEISEN[w].titel.padEnd(30)} ${pz(r.bis3).padStart(7)} ${pz(r.sieg).padStart(6)} ${(r.ende ? 'Welle ' + r.ende : '–').padStart(14)}   ${r.letzte.slice(1).map(k => String(k).padStart(3)).join(' ')}  ${(r.sieg ? minuten(r.zeit) : '–').padStart(9)} ${(r.sieg ? pz(r.tor) : '–').padStart(14)} ${pz(r.verloren).padStart(15)} ${String(r.hoechstens).padStart(11)}`); }
  return aus;
}
function danach(n) { // Drei Wellen zurück und Endlos: zwei Fragen, die die Tabelle nicht beantwortet
  for (const w of ['sinnvoll', 'lasch']) { const l = [0, 1, 2, 3].map(k => { let s = 0; for (let i = 0; i < n; i++) if (partie({ saat: i + 1, weise: w, rueckfaelle: k }).sieg) s++; return pz(s / n); }); console.log(`${SPIELWEISEN[w].titel}: Sieg nach höchstens 0 / 1 / 2 / 3 Rückfällen: ${l.join(' / ')}`); }
  for (const w of ['sinnvoll', 'geuebt']) { const l = []; for (let i = 0; i < n; i++) { const p = partie({ saat: i + 1, weise: w, endlos: true }); if (p.welle > 10) l.push(p); } if (l.length) console.log(`Endlos „${SPIELWEISEN[w].titel}“: Ende im Mittel in Welle ${mittel(l.map(p => p.welle)).toFixed(1)} (höchstens ${Math.max(...l.map(p => p.welle))}), Spielzeit ${minuten(mittel(l.map(p => p.zeit)))}, höchstens ${Math.max(...l.map(p => p.hoechstens))} Gegner zugleich`); }
}
function verlauf(r) { // je Welle: Tor, Gold, Ausbau, Dauer
  console.log(`\nVerlauf „${SPIELWEISEN[r.weise].titel}“ (Mittel aller Partien, die die Welle erreicht haben)\nWelle  Dauer  Gold zu Beginn  verdient  Tor vorher  Tor nachher  am Tor  Schützen  Grade zusammen  höchster Grad  Hagel-Anteil`);
  for (let w = 1; w <= 10; w++) { const l = r.partien.map(p => p.statistik.wellen.find(e => e.welle === w)).filter(Boolean); if (!l.length) break; const m = f => mittel(l.map(f)), sch = e => e.schaden.reduce((a, b) => a + b, 0); console.log(`${String(w).padStart(5)} ${m(e => e.dauer).toFixed(0).padStart(6)} ${m(e => e.gold).toFixed(0).padStart(15)} ${m(e => e.verdient).toFixed(0).padStart(9)} ${m(e => e.tor).toFixed(0).padStart(11)} ${m(e => e.torEnde ?? 0).toFixed(0).padStart(12)} ${m(e => e.amTor).toFixed(1).padStart(7)} ${m(e => e.schuetzen.filter(Boolean).length).toFixed(1).padStart(9)} ${m(e => e.schuetzen.reduce((a, b) => a + b, 0)).toFixed(1).padStart(15)} ${m(e => Math.max(...e.schuetzen)).toFixed(1).padStart(14)} ${pz(m(e => e.hagel / Math.max(1, e.hagel + sch(e)))).padStart(13)}`); }
}
export function abdeckung(p, r) { let n = 0; const P = PLAETZE[p], ds = 0.02; for (let s = SICHTBAR; s <= WEG_LAENGE - 0.3; s += ds) { const w = wegPunkt(s), d = Math.hypot(w.x - P.x, w.z - P.z); if (d <= r && (P.hoehe + BOGEN - wegHoehe(s) - BRUST) <= d * 0.9325) n += ds; } return n; }
function plaetzeTabelle() {
  console.log('\nWeg in Reichweite je Platz in Einheiten (Weg gesamt 44,1; in Klammern Sekunden für einen Späher), mit totem Winkel\nPlatz              Zusatz   Grad 1 ohne Zusatz   Grad 1        Grad 4        Grad 7        Grad 9        Tor erreichbar');
  PLAETZE.forEach((P, p) => { const b = WERTE.plaetze[p], f = r => { const l = abdeckung(p, r); return `${l.toFixed(1).padStart(5)} (${(l / WERTE.gegner.spaeher.tempo).toFixed(0).padStart(2)} s)`; }, g = n => WERTE.grade[n - 1].reichweite + b.reichweite; console.log(`${(P.name + ' ' + b.name).padEnd(18)} ${('+' + b.reichweite).padStart(5)}   ${f(WERTE.grade[0].reichweite).padEnd(18)}  ${[1, 4, 7, 9].map(n => f(g(n)).padEnd(13)).join(' ')} ${Math.hypot(P.x - TOR.x, P.z - 7.1) <= g(1) ? 'ab Grad 1' : Math.hypot(P.x - TOR.x, P.z - 7.1) <= g(9) ? 'später' : 'nein'}`); });
}

/* ================= Prüfungen ================= */
function pruefe() {
  let fehler = 0; const ok = (b, t) => { console.log((b ? '  ok      ' : '  FEHLER  ') + t); if (!b) fehler++; }, topf = (text = null) => ({ text, lies() { return this.text; }, schreibe(t) { this.text = t; }, loesche() { this.text = null; } });
  console.log('\nPrüfungen');
  const a = partie({ saat: 11 }), b = partie({ saat: 11 }), c = partie({ saat: 12 }); ok(JSON.stringify(a.L.zustand) === JSON.stringify(b.L.zustand), 'Gleicher Zufall ergibt denselben Ablauf'); ok(JSON.stringify(a.L.zustand) !== JSON.stringify(c.L.zustand), 'Anderer Zufall ergibt einen anderen Ablauf');
  let gleich = true, weiter = true; for (let w = 1; w <= 8; w++) { const t = topf(), p = partie({ saat: 3, weise: 'geuebt', bisWelle: w, speicher: t }); if (p.L.zustand.phase !== 'pause') break; p.L.speichern(); const neu = erzeugeLogik({ speicher: t }); gleich &&= neu.geladen === 'geladen' && JSON.stringify(neu.zustand) === JSON.stringify(p.L.zustand); p.L.starteWelle(); neu.starteWelle(); const la = [], lb = []; p.L.auf('gegner', e => la.push(e)); neu.auf('gegner', e => lb.push(e)); for (let i = 0; i < 400; i++) { p.L.update(0.05); neu.update(0.05); } weiter &&= la.length > 0 && JSON.stringify(la.map(e => ({ ...e, id: 0 }))) === JSON.stringify(lb.map(e => ({ ...e, id: 0 }))); }
  ok(gleich, 'Speichern und Laden ergibt denselben Zustand (nach den Wellen 1–8)'); ok(weiter, 'Nach dem Laden kommt genau dieselbe Welle');
  { const t = topf(), p = partie({ saat: 3, weise: 'geuebt', bisWelle: 4, speicher: t }), L = p.L; const gold = L.zustand.gold; L.starteWelle(); for (let i = 0; i < 200; i++) L.update(0.05); L.speichern(); const N = erzeugeLogik({ speicher: t }); ok(N.zustand.phase === 'pause' && N.zustand.welle === 5 && N.zustand.gold === gold, 'Mitten in der Welle gespeichert: geladen wird die Pause davor'); }
  { const t = topf(); partie({ saat: 2, weise: 'start', speicher: t }); const N = erzeugeLogik({ speicher: t }); ok(N.geladen === 'geladen' && N.zustand.phase === 'pause' && N.zustand.statistik.niederlagen === 1, 'Nach einer Niederlage geladen: Pause vor der verlorenen Welle, Statistik kennt die Niederlage'); }
  { const t = topf(); partie({ saat: 3, weise: 'geuebt', bisWelle: 4, speicher: t }); const gut = t.text, kaputt = ['', '{', '[]', 'null', '7', '"x"', '{}', gut.slice(0, gut.length / 2)]; const d = JSON.parse(gut); let alles = true;
    const teste = text => { try { const L = erzeugeLogik({ speicher: topf(text) }); alles &&= L.zustand.welle >= 1 && L.zustand.torLeben > 0 && Number.isFinite(L.zustand.gold); L.starteWelle(); for (let i = 0; i < 100; i++) L.update(0.1); L.statistikText(); L.vorschau(); return L.geladen; } catch (e) { alles = false; console.log('    ', e.message); return 'fehler'; } };
    kaputt.forEach(teste); let abgelehnt = 0, faelle = 0; const gehe = (o, pfad) => { for (const k of Object.keys(o)) { for (const x of [null, -1, 'x', 1e99, [], undefined]) { const kopie = JSON.parse(gut); let q = kopie; for (const s of pfad) q = q[s]; q[k] = x; faelle++; if (teste(JSON.stringify(kopie)) !== 'geladen') abgelehnt++; } if (o[k] && typeof o[k] === 'object' && pfad.length < 4) gehe(o[k], [...pfad, k]); } }; gehe(d, []);
    ok(alles, `Defekte Spielstände: ${kaputt.length + faelle} Fälle ohne Fehler, ${abgelehnt} führten zum Neubeginn`); ok(teste(gut.replace('"version":1', '"version":0')) === 'unlesbar', 'Alter Spielstand führt zum Neubeginn'); }
  { const L = erzeugeLogik({ speicher: { lies() { throw new Error('gesperrt'); }, schreibe() { throw new Error('voll'); }, loesche() { } } }); L.starteWelle(); ok(!L.speicherOk && L.zustand.phase === 'welle', 'Gesperrter Speicher: Spiel läuft weiter, speicherOk = false'); }
  { const p = partie({ saat: 2, weise: 'start' }), w = p.L.zustand.welle, g = p.L.zustand.gold; ok(p.L.zurueckfallen() && p.L.zustand.welle === Math.max(1, w - WERTE.rueckfall.wellen) && p.L.zustand.gold === g && p.L.zustand.torLeben === p.L.zustand.torMax, 'Drei Wellen zurück: Gold bleibt, Tor wieder heil'); }
  { let L; for (let s = 1; s < 60; s++) { const p = partie({ saat: s, weise: 'geuebt' }); if (p.sieg) { L = p.L; break; } } ok(!!L && L.endlos() && L.zustand.welle === 11 && L.zustand.phase === 'pause', 'Nach dem Sieg geht es mit Welle 11 weiter'); if (L) { let gut = true; for (let i = 0; i < 40; i++) { L.starteWelle(); let n = 0; const ab = L.auf('gegner', e => { n++; for (let k = 0; k < 9; k++) L.schaden(e.id, 1e9, { quelle: 0 }); }); for (let k = 0; k < 4000 && L.zustand.phase === 'welle'; k++) L.update(0.1); ab(); gut &&= n > 5 && n <= WERTE.endlos.hoechstens + 1 && L.zustand.phase === 'pause'; } ok(gut, `Endlos: 40 weitere Wellen bis Welle ${L.zustand.welle - 1} laufen durch`); L.speichern(); } }
  { const L = erzeugeLogik({ zufall: wuerfel(1) }); L.starteWelle(); for (let i = 0; i < 3000 && L.zustand.phase === 'welle'; i++) L.update(0.1); ok(L.zustand.phase === 'pause', 'Festgefahrene Welle (niemand trifft, niemand schlägt) endet von selbst'); }
  { let n = 0; const p = partie({ saat: 5, weise: 'sinnvoll' }); for (const w of p.statistik.wellen) n += w.gefallen; ok(!/undefined|NaN|null/.test(p.L.statistikText()), 'Statistiktext ohne Lücken'); }
  console.log(fehler ? `  ${fehler} Fehler` : '  alles in Ordnung'); return fehler;
}

if (typeof process !== 'undefined' && process.argv?.[1] && import.meta.url.endsWith('/' + process.argv[1].split('/').pop())) {
  const a = process.argv[2] ?? '', n = +a || 300, t0 = Date.now();
  if (a === 'plaetze') plaetzeTabelle(); else if (a === 'pruefe') process.exitCode = pruefe() ? 1 : 0; else if (a === 'text') console.log(partie({ saat: +process.argv[3] || 7 }).L.statistikText());
  else { const nur = process.argv[3]?.split(','); if (!nur) { process.exitCode = pruefe() ? 1 : 0; plaetzeTabelle(); } const r = tabelle(n, nur ?? Object.keys(SPIELWEISEN)); for (const e of r) if ((nur && nur.length < 3) || e.weise === 'sinnvoll') verlauf(e); if (!nur) { console.log(''); danach(Math.min(n, 200)); } console.log(`\nRechenzeit ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
}
