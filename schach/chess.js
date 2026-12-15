// Schachregeln – eigener Code, ohne Bibliothek. Läuft im Browser, im Web Worker und in Node.
// Brett im 0x88-Format: Feld = Reihe * 16 + Linie, Reihe 0 = 1. Reihe (weiße Seite).
// Figuren: 1 Bauer, 2 Springer, 3 Läufer, 4 Turm, 5 Dame, 6 König – Weiß positiv, Schwarz negativ.

export const BAUER = 1, SPRINGER = 2, LAEUFER = 3, TURM = 4, DAME = 5, KOENIG = 6;
export const WEISS = 1, SCHWARZ = -1;
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Zug als Ganzzahl: von | nach << 7 | Umwandlung << 14 | Merkmale << 17
export const F_SCHLAG = 1, F_EP = 2, F_ROCHADE = 4, F_DOPPEL = 8;
export const zugVon = m => m & 127;
export const zugNach = m => (m >> 7) & 127;
export const zugUmw = m => (m >> 14) & 7;
export const zugFlags = m => m >> 17;
const baueZug = (von, nach, umw, flags) => von | (nach << 7) | (umw << 14) | (flags << 17);

const SPRINGER_OFF = [-33, -31, -18, -14, 14, 18, 31, 33];
const LAEUFER_OFF = [-17, -15, 15, 17];
const TURM_OFF = [-16, -1, 1, 16];
const KOENIG_OFF = [-17, -16, -15, -1, 1, 15, 16, 17];
const BUCHSTABE = { p: BAUER, n: SPRINGER, b: LAEUFER, r: TURM, q: DAME, k: KOENIG };
const ZEICHEN = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const SAN_ZEICHEN = ['', '', 'N', 'B', 'R', 'Q', 'K'];

export const feldName = sq => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
export const feldAusName = s => (s.charCodeAt(1) - 49) * 16 + (s.charCodeAt(0) - 97);
export const feld64 = sq => (sq >> 4) * 8 + (sq & 7);        // 0 = a1 … 63 = h8
export const feld88 = i => (i >> 3) * 16 + (i & 7);

// Rochaderechte: 1 = Weiß kurz, 2 = Weiß lang, 4 = Schwarz kurz, 8 = Schwarz lang
const ROCHADE_MASKE = new Uint8Array(128).fill(15);
ROCHADE_MASKE[0] = 15 & ~2; ROCHADE_MASKE[7] = 15 & ~1; ROCHADE_MASKE[4] = 15 & ~3;
ROCHADE_MASKE[112] = 15 & ~8; ROCHADE_MASKE[119] = 15 & ~4; ROCHADE_MASKE[116] = 15 & ~12;

// Zobrist-Schlüssel: zwei 32-Bit-Hälften, fester Zufallsgenerator (gleich in allen Umgebungen)
let saat = 0x9e3779b9;
const zufall32 = () => { saat ^= saat << 13; saat ^= saat >>> 17; saat ^= saat << 5; return saat | 0; };
const Z1 = new Int32Array(13 * 128), Z2 = new Int32Array(13 * 128);
for (let i = 0; i < Z1.length; i++) { Z1[i] = zufall32(); Z2[i] = zufall32(); }
const ZR1 = new Int32Array(16), ZR2 = new Int32Array(16), ZE1 = new Int32Array(8), ZE2 = new Int32Array(8);
for (let i = 0; i < 16; i++) { ZR1[i] = zufall32(); ZR2[i] = zufall32(); }
for (let i = 0; i < 8; i++) { ZE1[i] = zufall32(); ZE2[i] = zufall32(); }
const ZS1 = zufall32(), ZS2 = zufall32();

export class Stellung {
  constructor(fen = START_FEN) { this.laden(fen); }

  laden(fen) {
    const teile = fen.trim().split(/\s+/);
    this.brett = new Int8Array(128);
    this.koenig = { 1: -1, '-1': -1 };
    let r = 7, f = 0;
    for (const ch of teile[0]) {
      if (ch === '/') { r--; f = 0; }
      else if (ch >= '1' && ch <= '8') f += +ch;
      else {
        const typ = BUCHSTABE[ch.toLowerCase()];
        if (!typ) throw new Error('Ungültige FEN');
        const farbe = ch === ch.toUpperCase() ? 1 : -1;
        const sq = r * 16 + f;
        this.brett[sq] = typ * farbe;
        if (typ === KOENIG) this.koenig[farbe] = sq;
        f++;
      }
    }
    this.amZug = teile[1] === 'b' ? -1 : 1;
    this.rochade = 0;
    const rs = teile[2] || '-';
    if (rs.includes('K')) this.rochade |= 1; if (rs.includes('Q')) this.rochade |= 2;
    if (rs.includes('k')) this.rochade |= 4; if (rs.includes('q')) this.rochade |= 8;
    this.ep = teile[3] && teile[3] !== '-' ? feldAusName(teile[3]) : -1;
    this.halbzuege = +(teile[4] || 0);
    this.zugnummer = +(teile[5] || 1);
    this.stapel = [];
    this.schluesselNeu();
    this.verlauf1 = [this.h1]; this.verlauf2 = [this.h2];
  }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let leer = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.brett[r * 16 + f];
        if (!p) { leer++; continue; }
        if (leer) { s += leer; leer = 0; }
        const c = ZEICHEN[Math.abs(p)];
        s += p > 0 ? c.toUpperCase() : c;
      }
      if (leer) s += leer;
      if (r) s += '/';
    }
    let rs = (this.rochade & 1 ? 'K' : '') + (this.rochade & 2 ? 'Q' : '') + (this.rochade & 4 ? 'k' : '') + (this.rochade & 8 ? 'q' : '');
    return `${s} ${this.amZug > 0 ? 'w' : 'b'} ${rs || '-'} ${this.ep >= 0 ? feldName(this.ep) : '-'} ${this.halbzuege} ${this.zugnummer}`;
  }

  // en passant zählt für die Stellungsgleichheit nur, wenn ein gegnerischer Bauer daneben steht
  epZaehlt() {
    if (this.ep < 0) return false;
    const bauer = BAUER * this.amZug, hinter = this.ep - 16 * this.amZug;
    return ((hinter - 1) & 0x88) === 0 && this.brett[hinter - 1] === bauer ||
           ((hinter + 1) & 0x88) === 0 && this.brett[hinter + 1] === bauer;
  }

  schluesselNeu() {
    let a = 0, b = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = this.brett[sq];
      if (p) { a ^= Z1[(p + 6) * 128 + sq]; b ^= Z2[(p + 6) * 128 + sq]; }
    }
    a ^= ZR1[this.rochade]; b ^= ZR2[this.rochade];
    if (this.epZaehlt()) { a ^= ZE1[this.ep & 7]; b ^= ZE2[this.ep & 7]; }
    if (this.amZug < 0) { a ^= ZS1; b ^= ZS2; }
    this.h1 = a; this.h2 = b;
  }

  // Wird Feld sq von Farbe 'von' angegriffen?
  angegriffen(sq, von) {
    const b = this.brett;
    // Bauern
    if (von > 0) {
      if (!((sq - 15) & 0x88) && b[sq - 15] === BAUER) return true;
      if (!((sq - 17) & 0x88) && b[sq - 17] === BAUER) return true;
    } else {
      if (!((sq + 15) & 0x88) && b[sq + 15] === -BAUER) return true;
      if (!((sq + 17) & 0x88) && b[sq + 17] === -BAUER) return true;
    }
    const sp = SPRINGER * von, ko = KOENIG * von, la = LAEUFER * von, tu = TURM * von, da = DAME * von;
    for (let i = 0; i < 8; i++) {
      const t = sq + SPRINGER_OFF[i];
      if (!(t & 0x88) && b[t] === sp) return true;
      const k = sq + KOENIG_OFF[i];
      if (!(k & 0x88) && b[k] === ko) return true;
    }
    for (let i = 0; i < 4; i++) {
      const d = LAEUFER_OFF[i];
      for (let t = sq + d; !(t & 0x88); t += d) {
        const p = b[t];
        if (p) { if (p === la || p === da) return true; break; }
      }
      const e = TURM_OFF[i];
      for (let t = sq + e; !(t & 0x88); t += e) {
        const p = b[t];
        if (p) { if (p === tu || p === da) return true; break; }
      }
    }
    return false;
  }

  imSchach(farbe = this.amZug) { return this.angegriffen(this.koenig[farbe], -farbe); }

  // Pseudo-legale Züge (König kann danach im Schach stehen); nurSchlaege: Schläge und Umwandlungen
  zuegeErzeugen(liste = [], nurSchlaege = false) {
    const b = this.brett, s = this.amZug;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (p * s <= 0) continue;
      const typ = p * s;
      if (typ === BAUER) {
        const vor = 16 * s, reihe = sq >> 4;
        const umwReihe = s > 0 ? 6 : 1, startReihe = s > 0 ? 1 : 6;
        const t = sq + vor;
        if (!b[t]) {
          if (reihe === umwReihe) {
            liste.push(baueZug(sq, t, DAME, 0));
            if (!nurSchlaege) { liste.push(baueZug(sq, t, SPRINGER, 0), baueZug(sq, t, TURM, 0), baueZug(sq, t, LAEUFER, 0)); }
          } else if (!nurSchlaege) {
            liste.push(baueZug(sq, t, 0, 0));
            if (reihe === startReihe && !b[t + vor]) liste.push(baueZug(sq, t + vor, 0, F_DOPPEL));
          }
        }
        for (const d of [vor - 1, vor + 1]) {
          const z = sq + d;
          if (z & 0x88) continue;
          if (b[z] * s < 0) {
            if (reihe === umwReihe) {
              liste.push(baueZug(sq, z, DAME, F_SCHLAG), baueZug(sq, z, SPRINGER, F_SCHLAG),
                baueZug(sq, z, TURM, F_SCHLAG), baueZug(sq, z, LAEUFER, F_SCHLAG));
            } else liste.push(baueZug(sq, z, 0, F_SCHLAG));
          } else if (z === this.ep) liste.push(baueZug(sq, z, 0, F_SCHLAG | F_EP));
        }
        continue;
      }
      if (typ === SPRINGER || typ === KOENIG) {
        const off = typ === SPRINGER ? SPRINGER_OFF : KOENIG_OFF;
        for (let i = 0; i < 8; i++) {
          const t = sq + off[i];
          if (t & 0x88) continue;
          const q = b[t];
          if (!q) { if (!nurSchlaege) liste.push(baueZug(sq, t, 0, 0)); }
          else if (q * s < 0) liste.push(baueZug(sq, t, 0, F_SCHLAG));
        }
        if (typ === KOENIG && !nurSchlaege) this.rochadenErzeugen(liste);
        continue;
      }
      const richtungen = typ === LAEUFER ? LAEUFER_OFF : typ === TURM ? TURM_OFF : KOENIG_OFF;
      for (const d of richtungen) {
        for (let t = sq + d; !(t & 0x88); t += d) {
          const q = b[t];
          if (!q) { if (!nurSchlaege) liste.push(baueZug(sq, t, 0, 0)); continue; }
          if (q * s < 0) liste.push(baueZug(sq, t, 0, F_SCHLAG));
          break;
        }
      }
    }
    return liste;
  }

  rochadenErzeugen(liste) {
    const b = this.brett, s = this.amZug, g = -s;
    if (s > 0) {
      if (this.koenig[1] !== 4) return;
      if ((this.rochade & 1) && b[7] === TURM && !b[5] && !b[6] &&
          !this.angegriffen(4, g) && !this.angegriffen(5, g) && !this.angegriffen(6, g)) liste.push(baueZug(4, 6, 0, F_ROCHADE));
      if ((this.rochade & 2) && b[0] === TURM && !b[1] && !b[2] && !b[3] &&
          !this.angegriffen(4, g) && !this.angegriffen(3, g) && !this.angegriffen(2, g)) liste.push(baueZug(4, 2, 0, F_ROCHADE));
    } else {
      if (this.koenig[-1] !== 116) return;
      if ((this.rochade & 4) && b[119] === -TURM && !b[117] && !b[118] &&
          !this.angegriffen(116, g) && !this.angegriffen(117, g) && !this.angegriffen(118, g)) liste.push(baueZug(116, 118, 0, F_ROCHADE));
      if ((this.rochade & 8) && b[112] === -TURM && !b[113] && !b[114] && !b[115] &&
          !this.angegriffen(116, g) && !this.angegriffen(115, g) && !this.angegriffen(114, g)) liste.push(baueZug(116, 114, 0, F_ROCHADE));
    }
  }

  // Zug ausführen. Gibt false zurück (und nimmt ihn zurück), wenn der eigene König danach im Schach steht.
  ziehen(m) {
    const b = this.brett;
    const von = m & 127, nach = (m >> 7) & 127, umw = (m >> 14) & 7, fl = m >> 17;
    const p = b[von], s = p > 0 ? 1 : -1;
    let geschlagen = b[nach], schlagFeld = nach;
    if (fl & F_EP) { schlagFeld = nach - 16 * s; geschlagen = b[schlagFeld]; }
    this.stapel.push(m, geschlagen, this.rochade, this.ep, this.halbzuege, this.h1, this.h2);
    let a = this.h1, c = this.h2;
    a ^= ZR1[this.rochade]; c ^= ZR2[this.rochade];
    if (this.epZaehlt()) { a ^= ZE1[this.ep & 7]; c ^= ZE2[this.ep & 7]; }
    a ^= Z1[(p + 6) * 128 + von]; c ^= Z2[(p + 6) * 128 + von];
    if (geschlagen) { a ^= Z1[(geschlagen + 6) * 128 + schlagFeld]; c ^= Z2[(geschlagen + 6) * 128 + schlagFeld]; b[schlagFeld] = 0; }
    const neu = umw ? umw * s : p;
    b[nach] = neu; b[von] = 0;
    a ^= Z1[(neu + 6) * 128 + nach]; c ^= Z2[(neu + 6) * 128 + nach];
    if (fl & F_ROCHADE) {
      const tv = nach > von ? nach + 1 : nach - 2, tn = nach > von ? nach - 1 : nach + 1, t = b[tv];
      b[tn] = t; b[tv] = 0;
      a ^= Z1[(t + 6) * 128 + tv] ^ Z1[(t + 6) * 128 + tn]; c ^= Z2[(t + 6) * 128 + tv] ^ Z2[(t + 6) * 128 + tn];
    }
    if (p * s === KOENIG) this.koenig[s] = nach;
    this.rochade &= ROCHADE_MASKE[von] & ROCHADE_MASKE[nach];
    this.ep = fl & F_DOPPEL ? von + 16 * s : -1;
    this.halbzuege = (p * s === BAUER || geschlagen) ? 0 : this.halbzuege + 1;
    if (s < 0) this.zugnummer++;
    this.amZug = -s;
    a ^= ZR1[this.rochade] ^ ZS1; c ^= ZR2[this.rochade] ^ ZS2;
    if (this.epZaehlt()) { a ^= ZE1[this.ep & 7]; c ^= ZE2[this.ep & 7]; }
    this.h1 = a; this.h2 = c;
    this.verlauf1.push(a); this.verlauf2.push(c);
    if (this.angegriffen(this.koenig[s], -s)) { this.zuruecknehmen(); return false; }
    return true;
  }

  zuruecknehmen() {
    const st = this.stapel, b = this.brett;
    const h2 = st.pop(), h1 = st.pop(), halb = st.pop(), ep = st.pop(), roch = st.pop(), geschlagen = st.pop(), m = st.pop();
    const von = m & 127, nach = (m >> 7) & 127, umw = (m >> 14) & 7, fl = m >> 17;
    const s = -this.amZug;
    const p = umw ? BAUER * s : b[nach];
    b[von] = p; b[nach] = 0;
    if (fl & F_EP) b[nach - 16 * s] = geschlagen; else b[nach] = geschlagen;
    if (fl & F_ROCHADE) {
      const tv = nach > von ? nach + 1 : nach - 2, tn = nach > von ? nach - 1 : nach + 1;
      b[tv] = b[tn]; b[tn] = 0;
    }
    if (p * s === KOENIG) this.koenig[s] = von;
    this.rochade = roch; this.ep = ep; this.halbzuege = halb;
    if (s < 0) this.zugnummer--;
    this.amZug = s; this.h1 = h1; this.h2 = h2;
    this.verlauf1.pop(); this.verlauf2.pop();
    return m;
  }

  legaleZuege() {
    const alle = this.zuegeErzeugen([]), legal = [];
    for (const m of alle) if (this.ziehen(m)) { this.zuruecknehmen(); legal.push(m); }
    return legal;
  }

  letzterZug() { return this.stapel.length ? this.stapel[this.stapel.length - 7] : 0; }

  perft(tiefe) {
    if (tiefe === 0) return 1;
    const liste = this.zuegeErzeugen([]);
    let n = 0;
    for (const m of liste) {
      if (!this.ziehen(m)) continue;
      n += tiefe === 1 ? 1 : this.perft(tiefe - 1);
      this.zuruecknehmen();
    }
    return n;
  }

  // Wie oft kam die aktuelle Stellung schon vor (inklusive jetzt)?
  wiederholungen() {
    const v1 = this.verlauf1, v2 = this.verlauf2, n = v1.length - 1;
    let z = 1;
    for (let i = n - 2; i >= 0 && i >= n - this.halbzuege; i -= 2) if (v1[i] === this.h1 && v2[i] === this.h2) z++;
    return z;
  }

  ungenuegendesMaterial() {
    let leichte = 0, laeuferFarben = 0, springer = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const t = Math.abs(this.brett[sq]);
      if (!t || t === KOENIG) continue;
      if (t === BAUER || t === TURM || t === DAME) return false;
      leichte++;
      if (t === SPRINGER) springer++;
      else laeuferFarben |= 1 << (((sq >> 4) + (sq & 7)) & 1);
    }
    if (leichte <= 1) return true;
    return springer === 0 && laeuferFarben !== 3;   // nur Läufer, alle auf gleichfarbigen Feldern
  }

  // Ergebnis: null (läuft) oder { ergebnis: '1-0' | '0-1' | '1/2-1/2', grund }
  status() {
    const legal = this.legaleZuege();
    if (!legal.length) {
      if (this.imSchach()) return { ergebnis: this.amZug > 0 ? '0-1' : '1-0', grund: 'matt' };
      return { ergebnis: '1/2-1/2', grund: 'patt' };
    }
    if (this.ungenuegendesMaterial()) return { ergebnis: '1/2-1/2', grund: 'material' };
    if (this.halbzuege >= 100) return { ergebnis: '1/2-1/2', grund: '50' };
    if (this.wiederholungen() >= 3) return { ergebnis: '1/2-1/2', grund: 'wiederholung' };
    return null;
  }

  // Standard-Notation (englische Buchstaben, wie in PGN)
  san(m, legal = this.legaleZuege()) {
    const von = zugVon(m), nach = zugNach(m), umw = zugUmw(m), fl = zugFlags(m);
    let s;
    if (fl & F_ROCHADE) s = nach > von ? 'O-O' : 'O-O-O';
    else {
      const typ = Math.abs(this.brett[von]);
      const schlag = fl & F_SCHLAG;
      if (typ === BAUER) {
        s = (schlag ? 'abcdefgh'[von & 7] + 'x' : '') + feldName(nach) + (umw ? '=' + SAN_ZEICHEN[umw] : '');
      } else {
        let gleicheLinie = false, gleicheReihe = false, andere = false;
        for (const o of legal) {
          const ov = zugVon(o);
          if (ov === von || zugNach(o) !== nach || Math.abs(this.brett[ov]) !== typ) continue;
          andere = true;
          if ((ov & 7) === (von & 7)) gleicheLinie = true;
          if ((ov >> 4) === (von >> 4)) gleicheReihe = true;
        }
        let zusatz = '';
        if (andere) {
          if (!gleicheLinie) zusatz = 'abcdefgh'[von & 7];
          else if (!gleicheReihe) zusatz = String((von >> 4) + 1);
          else zusatz = feldName(von);
        }
        s = SAN_ZEICHEN[typ] + zusatz + (schlag ? 'x' : '') + feldName(nach);
      }
    }
    if (this.ziehen(m)) {
      if (this.imSchach()) s += this.legaleZuege().length ? '+' : '#';
      this.zuruecknehmen();
    }
    return s;
  }

  uci(m) { return feldName(zugVon(m)) + feldName(zugNach(m)) + (zugUmw(m) ? ZEICHEN[zugUmw(m)] : ''); }

  zugAusUci(u, legal = this.legaleZuege()) {
    const von = feldAusName(u.slice(0, 2)), nach = feldAusName(u.slice(2, 4));
    const umw = u[4] ? BUCHSTABE[u[4]] : 0;
    return legal.find(m => zugVon(m) === von && zugNach(m) === nach && zugUmw(m) === umw) || 0;
  }

  zugAusSan(san, legal = this.legaleZuege()) {
    const sauber = san.replace(/[+#?!]/g, '');
    return legal.find(m => this.san(m, legal).replace(/[+#]/g, '') === sauber) || 0;
  }

  figur(sq) { return this.brett[sq]; }
}

// Bequemer Aufbau: Stellung aus Start-FEN und UCI-Zugliste (für Worker und Wiederherstellung)
export function stellungAus(startFen, uciZuege = []) {
  const st = new Stellung(startFen || START_FEN);
  for (const u of uciZuege) {
    const m = st.zugAusUci(u);
    if (!m || !st.ziehen(m)) throw new Error('Ungültiger Zug ' + u);
  }
  return st;
}
