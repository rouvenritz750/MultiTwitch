// Schach-Engine: Negamax mit Alpha-Beta, Quiescence, Transpositionstabelle, Zugsortierung.
// Bewertung: Figurenwerte + Positionstabellen (Mittelspiel/Endspiel überblendet).
// Spielstärke der Computergegner wird über die Parameter in STUFEN dosiert.
import { Stellung, stellungAus, BAUER, SPRINGER, LAEUFER, TURM, DAME, KOENIG,
  zugVon, zugNach, zugUmw, zugFlags, F_SCHLAG } from './chess.js';

// ---------- Spielstärke ----------
// tiefe:        Suchtiefe in Halbzügen [min, max] – pro Zug zufällig gewählt
// qTiefe:       wie viele Schlagabtausch-Halbzüge am Suchende noch geprüft werden (0 = gar keine)
// kurzsichtig:  Wahrscheinlichkeit, nur 1 Halbzug ohne Schlagabtausch zu rechnen (übersieht hängende Figuren)
// rauschen:     Standardabweichung des Zufallsrauschens auf die Bewertung (Centibauern)
// ungenau:      Wahrscheinlichkeit einer Ungenauigkeit (zweit- bis viertbester Zug, höchstens ungenauMarge schlechter)
// grob:         Wahrscheinlichkeit eines groben Fehlers (beliebiger Zug, höchstens grobMarge schlechter)
// mattSehen:    Wahrscheinlichkeit, ein gefundenes Matt auch wirklich zu spielen
// zeit:         Zeitlimit der Suche in ms
export const STUFEN = {
  800:  { tiefe: [1, 2], qTiefe: 1, kurzsichtig: 0.2,  rauschen: 60, ungenau: 0.22, ungenauMarge: 200, grob: 0.07, grobMarge: Infinity, mattSehen: 0.6,  zeit: 600 },
  1000: { tiefe: [2, 3], qTiefe: 3, kurzsichtig: 0.08, rauschen: 40, ungenau: 0.18, ungenauMarge: 150, grob: 0.04, grobMarge: 500,      mattSehen: 0.85, zeit: 900 },
  1200: { tiefe: [3, 4], qTiefe: 8, kurzsichtig: 0.03, rauschen: 25, ungenau: 0.12, ungenauMarge: 100, grob: 0.02, grobMarge: 350,      mattSehen: 1,    zeit: 1300 },
};
export const TIPP = { tiefe: [7, 7], qTiefe: 12, zeit: 1500 };

export const MATT = 100000;
const UNENDLICH = 1000000;
const WERT = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];

// Positionstabellen aus weißer Sicht, a8 zuerst (so wie man das Brett liest)
const PST = [[],
  [ 0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ 0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
];
const KOENIG_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];

const mitteAbstand = sq => { const r = sq >> 4, f = sq & 7; return Math.max(3 - r, r - 4) + Math.max(3 - f, f - 4); };

// Bewertung aus Sicht der Seite am Zug (Centibauern)
export function bewerten(st) {
  const b = st.brett;
  let mg = 0, eg = 0, phase = 0, laeuferW = 0, laeuferS = 0, matW = 0, matS = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p) continue;
    const typ = p > 0 ? p : -p, r = sq >> 4, f = sq & 7;
    const idx = p > 0 ? (7 - r) * 8 + f : r * 8 + f;
    const s = p > 0 ? 1 : -1;
    phase += PHASE[typ];
    if (typ === KOENIG) { mg += s * PST[6][idx]; eg += s * KOENIG_END[idx]; continue; }
    const w = WERT[typ] + PST[typ][idx];
    mg += s * w; eg += s * w;
    if (typ === BAUER) eg += s * (p > 0 ? r - 1 : 6 - r) * 8;          // im Endspiel Bauern nach vorne
    if (typ === LAEUFER) { if (s > 0) laeuferW++; else laeuferS++; }
    if (s > 0) matW += WERT[typ]; else matS += WERT[typ];
  }
  if (laeuferW >= 2) { mg += 30; eg += 40; }
  if (laeuferS >= 2) { mg -= 30; eg -= 40; }
  if (phase > 24) phase = 24;
  // Matt-Hilfe im Endspiel: gegnerischen König an den Rand drängen, eigenen König heranführen
  const diff = matW - matS;
  if (phase <= 8 && Math.abs(diff) >= 300) {
    const sieger = diff > 0 ? 1 : -1;
    const kV = st.koenig[-sieger], kS = st.koenig[sieger];
    const abstand = Math.max(Math.abs((kV >> 4) - (kS >> 4)), Math.abs((kV & 7) - (kS & 7)));
    eg += sieger * (mitteAbstand(kV) * 12 + (7 - abstand) * 6);
  }
  const wert = (mg * phase + eg * (24 - phase)) / 24;
  return Math.round(wert) * st.amZug;
}

// ---------- Suche ----------
const TT_GROESSE = 1 << 18, TT_MASKE = TT_GROESSE - 1;
const ttS = new Int32Array(TT_GROESSE), ttZug = new Int32Array(TT_GROESSE), ttWert = new Int32Array(TT_GROESSE);
const ttTiefe = new Int8Array(TT_GROESSE), ttArt = new Int8Array(TT_GROESSE);   // Art: 0 leer, 1 genau, 2 untere, 3 obere Schranke
const STOP = { stop: true };

class Suche {
  constructor(st, qTiefe, zeit) {
    this.st = st; this.qTiefe = qTiefe;
    this.ende = Date.now() + zeit; this.zeitPruefen = false;
    ttArt.fill(0);   // jede Suche frisch – Gegner verschiedener Stärke sollen sich nicht gegenseitig helfen
    this.knoten = 0;
    this.killer = Array.from({ length: 64 }, () => [0, 0]);
    this.historie = new Int32Array(128 * 128);
  }

  uhr() { if ((++this.knoten & 1023) === 0 && this.zeitPruefen && Date.now() > this.ende) throw STOP; }

  sortierwert(m, ttZug, ply) {
    if (m === ttZug) return 1e7;
    const b = this.st.brett, fl = zugFlags(m);
    if (fl & F_SCHLAG) {
      const opfer = Math.abs(b[zugNach(m)]) || BAUER, taeter = Math.abs(b[zugVon(m)]);
      return 1e6 + WERT[opfer] * 10 - WERT[taeter];
    }
    if (zugUmw(m)) return 9e5 + WERT[zugUmw(m)];
    const k = this.killer[ply];
    if (k && (m === k[0] || m === k[1])) return 8e5;
    return this.historie[zugVon(m) * 128 + zugNach(m)];
  }

  sortieren(liste, ttZug, ply) {
    const w = liste.map(m => this.sortierwert(m, ttZug, ply));
    const idx = liste.map((_, i) => i).sort((a, b) => w[b] - w[a]);
    return idx.map(i => liste[i]);
  }

  quies(alpha, beta, ply, qd) {
    this.uhr();
    const stand = bewerten(this.st);
    if (qd <= 0 || ply > 60) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const liste = this.sortieren(this.st.zuegeErzeugen([], true), 0, 63);
    for (const m of liste) {
      // Delta-Pruning: selbst der Gewinn der Figur reicht nicht an alpha heran
      const opfer = Math.abs(this.st.brett[zugNach(m)]) || BAUER;
      if (!zugUmw(m) && stand + WERT[opfer] + 200 < alpha) continue;
      if (!this.st.ziehen(m)) continue;
      const w = -this.quies(-beta, -alpha, ply + 1, qd - 1);
      this.st.zuruecknehmen();
      if (w >= beta) return w;
      if (w > alpha) alpha = w;
    }
    return alpha;
  }

  negamax(tiefe, alpha, beta, ply) {
    this.uhr();
    const st = this.st;
    if (ply > 0 && (st.halbzuege >= 100 || st.wiederholungen() >= 2)) return 0;
    const schach = st.imSchach();
    if (schach && ply < 40) tiefe++;
    if (tiefe <= 0) return this.qTiefe > 0 ? this.quies(alpha, beta, ply, this.qTiefe) : bewerten(st);

    const i = st.h1 & TT_MASKE;
    let besterTT = 0;
    if (ttArt[i] && ttS[i] === st.h2) {
      besterTT = ttZug[i];
      if (ttTiefe[i] >= tiefe && ply > 0) {
        let w = ttWert[i];
        if (w > MATT - 1000) w -= ply; else if (w < -MATT + 1000) w += ply;
        if (ttArt[i] === 1) return w;
        if (ttArt[i] === 2 && w > alpha) alpha = w;
        else if (ttArt[i] === 3 && w < beta) beta = w;
        if (alpha >= beta) return w;
      }
    }
    const alphaStart = alpha;
    const liste = this.sortieren(st.zuegeErzeugen([]), besterTT, ply);
    let bester = -UNENDLICH, besterZug = 0, legal = 0;
    for (const m of liste) {
      if (!st.ziehen(m)) continue;
      legal++;
      const w = -this.negamax(tiefe - 1, -beta, -alpha, ply + 1);
      st.zuruecknehmen();
      if (w > bester) { bester = w; besterZug = m; }
      if (w > alpha) alpha = w;
      if (alpha >= beta) {
        if (!(zugFlags(m) & F_SCHLAG)) {
          const k = this.killer[ply];
          if (k && k[0] !== m) { k[1] = k[0]; k[0] = m; }
          this.historie[zugVon(m) * 128 + zugNach(m)] += tiefe * tiefe;
        }
        break;
      }
    }
    if (!legal) return schach ? -MATT + ply : 0;
    let sw = bester;
    if (sw > MATT - 1000) sw += ply; else if (sw < -MATT + 1000) sw -= ply;
    ttS[i] = st.h2; ttZug[i] = besterZug; ttWert[i] = sw; ttTiefe[i] = tiefe;
    ttArt[i] = bester <= alphaStart ? 3 : bester >= beta ? 2 : 1;
    return bester;
  }

  // Bewertet alle Wurzelzüge. Züge, die mehr als 'marge' schlechter als der beste sind, bekommen nur eine obere Schranke.
  wurzel(maxTiefe, marge) {
    const st = this.st, basis = st.stapel.length;
    let ergebnisse = st.legaleZuege().map(m => ({ m, wert: 0, genau: true }));
    if (!ergebnisse.length) return { ergebnisse: [], tiefe: 0 };
    let fertig = null, erreicht = 0;
    for (let t = 1; t <= maxTiefe; t++) {
      this.zeitPruefen = t > 1;
      try {
        let bester = -UNENDLICH;
        for (const e of ergebnisse) {
          const unten = bester === -UNENDLICH ? -UNENDLICH : bester - marge;
          st.ziehen(e.m);
          const w = -this.negamax(t - 1, -UNENDLICH, -unten, 1);
          st.zuruecknehmen();
          e.wert = w; e.genau = w > unten || bester === -UNENDLICH;
          if (w > bester) bester = w;
        }
        ergebnisse.sort((a, b) => b.wert - a.wert);
        fertig = ergebnisse.map(e => ({ ...e }));
        erreicht = t;
        if (Math.abs(bester) > MATT - 1000) break;
      } catch (e) {
        if (e !== STOP) throw e;
        while (st.stapel.length > basis) st.zuruecknehmen();
        break;
      }
    }
    return { ergebnisse: fertig, tiefe: erreicht };
  }
}

function gauss(rng) {
  let u = 0, v = 0;
  while (!u) u = rng(); while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Zug für einen Computergegner wählen – Stärke nach STUFEN
export function botZug(st, stufe, rng = Math.random) {
  const p = typeof stufe === 'object' ? stufe : STUFEN[stufe];
  let tiefe = p.tiefe[0] + Math.floor(rng() * (p.tiefe[1] - p.tiefe[0] + 1)), q = p.qTiefe;
  if (rng() < p.kurzsichtig) { tiefe = 1; q = 0; }
  const marge = Math.max(p.ungenauMarge, p.rauschen * 3, 50);
  const suche = new Suche(st, q, p.zeit);
  const { ergebnisse, tiefe: erreicht } = suche.wurzel(tiefe, marge);
  if (!ergebnisse || !ergebnisse.length) return null;
  const best = ergebnisse[0];
  let wahl = best, art = 'bester';
  const r = rng();
  if (best.wert > MATT - 1000 && rng() < p.mattSehen) { wahl = best; art = 'matt'; }
  else if (r < p.grob && ergebnisse.length > 1) {
    const k = ergebnisse.slice(1).filter(e => e.wert >= best.wert - p.grobMarge);
    if (k.length) { wahl = k[Math.floor(rng() * k.length)]; art = 'grob'; }
  } else if (r < p.grob + p.ungenau && ergebnisse.length > 1) {
    const k = ergebnisse.slice(1, 4).filter(e => e.genau && e.wert >= best.wert - p.ungenauMarge);
    if (k.length) { wahl = k[Math.floor(rng() * k.length)]; art = 'ungenau'; }
  } else {
    let max = -Infinity;
    for (const e of ergebnisse) {
      if (!e.genau) continue;
      const w = e.wert + (Math.abs(e.wert) > MATT - 1000 ? 0 : gauss(rng) * p.rauschen);
      if (w > max) { max = w; wahl = e; }
    }
    art = wahl === best ? 'bester' : 'rauschen';
  }
  return { zug: wahl.m, uci: st.uci(wahl.m), wert: best.wert, tiefe: erreicht, knoten: suche.knoten, art };
}

// Bester Zug mit starker Suche (Tipp-Knopf, Remis-Bewertung)
export function besterZug(st, p = TIPP) {
  const suche = new Suche(st, p.qTiefe, p.zeit);
  const { ergebnisse, tiefe } = suche.wurzel(p.tiefe[1], 0);
  if (!ergebnisse || !ergebnisse.length) return null;
  return { zug: ergebnisse[0].m, uci: st.uci(ergebnisse[0].m), wert: ergebnisse[0].wert, tiefe, knoten: suche.knoten };
}

// Gemeinsame Nachrichten-Verarbeitung für Worker und Fallback im Hauptthread
export function bearbeite(n) {
  const st = stellungAus(n.fen, n.zuege);
  if (n.art === 'zug') return botZug(st, n.stufe);
  if (n.art === 'tipp') return besterZug(st);
  if (n.art === 'bewerten') return besterZug(st, { tiefe: [4, 4], qTiefe: 8, zeit: 500 });
  return null;
}

export { Stellung };
