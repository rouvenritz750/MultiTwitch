// Grenzwacht – Spielwerte (Balance). Alles Zahlen, keine three.js-Abhängigkeit.

export const SPEICHER_SCHLUESSEL = 'grenzwacht-v1';
export const SPEICHER_VERSION = 1;

// Neun Stufen eines Turms. kosten = Preis, um AUF diese Stufe zu verbessern (Stufe 0 kommt mit dem Turm).
// schaden je Pfeil, reichweite in Einheiten, rate = Schüsse pro Sekunde, krit = Chance, kritFaktor = Multiplikator.
export const STUFEN = [
  { id: 'mensch1', volk: 'mensch', stufe: 1, schaden: 5, reichweite: 5.0, rate: 1.0, krit: 0, kritFaktor: 1, kosten: 0 },
  { id: 'mensch2', volk: 'mensch', stufe: 2, schaden: 9, reichweite: 5.3, rate: 1.1, krit: 0, kritFaktor: 1, kosten: 30 },
  { id: 'mensch3', volk: 'mensch', stufe: 3, schaden: 15, reichweite: 5.6, rate: 1.2, krit: 0, kritFaktor: 1, kosten: 100 },
  // Volkswechsel: Zwerge mit Armbrust – viel Schaden pro Schuss, etwas langsamer.
  { id: 'zwerg1', volk: 'zwerg', stufe: 1, schaden: 45, reichweite: 5.8, rate: 0.75, krit: 0.05, kritFaktor: 2, kosten: 650 },
  { id: 'zwerg2', volk: 'zwerg', stufe: 2, schaden: 80, reichweite: 6.0, rate: 0.8, krit: 0.05, kritFaktor: 2, kosten: 1700 },
  { id: 'zwerg3', volk: 'zwerg', stufe: 3, schaden: 140, reichweite: 6.3, rate: 0.85, krit: 0.08, kritFaktor: 2, kosten: 4200 },
  // Volkswechsel: Elben – schnell, weit, kritische Treffer.
  { id: 'elb1', volk: 'elb', stufe: 1, schaden: 190, reichweite: 7.0, rate: 2.0, krit: 0.2, kritFaktor: 2.5, kosten: 18000 },
  { id: 'elb2', volk: 'elb', stufe: 2, schaden: 320, reichweite: 7.5, rate: 2.3, krit: 0.25, kritFaktor: 2.75, kosten: 45000 },
  { id: 'elb3', volk: 'elb', stufe: 3, schaden: 520, reichweite: 8.0, rate: 2.6, krit: 0.3, kritFaktor: 3, kosten: 110000 },
];

export const VOLK_NAME = { mensch: 'Menschen', zwerg: 'Zwerge', elb: 'Elben' };
export const ROEMISCH = ['', 'I', 'II', 'III'];

// Preis für den n-ten Turm (Index = Anzahl schon gebauter Türme). Der erste ist geschenkt.
export const PLATZ_KOSTEN = [0, 40, 140, 400, 1100, 3000, 8000, 22000, 55000];

// Stellt sicher, dass für jeden Platz ein Preis existiert, auch wenn die Karte mehr Plätze hat.
export function platzKosten(anzahl) {
  if (anzahl < PLATZ_KOSTEN.length) return PLATZ_KOSTEN[anzahl];
  return Math.round(PLATZ_KOSTEN[PLATZ_KOSTEN.length - 1] * Math.pow(2.6, anzahl - PLATZ_KOSTEN.length + 1));
}

// Wellen
export const BASIS_LEBEN = 10;          // Leben eines Gegners mit relativem Leben 1 in Welle 1
export const LEBEN_FAKTOR = 1.12;        // × je Welle
export const BASIS_GOLD = 4;
export const GOLD_FAKTOR = 1.1;        // × je Welle
export const LAUF_FAKTOR = 1.45;        // globale Laufgeschwindigkeit der Gegner (der Weg ist lang)
export const WELLEN_PAUSE = 3.5;         // Sekunden zwischen den Wellen
export const TOR_FESTIGKEIT = 20;
export const RUECKSCHRITT = 3;           // Wellen zurück, wenn das Tor fällt
export const TEMPO_3_AB_WELLE = 15;
export const OFFLINE_MAX_S = 8 * 3600;
export const OFFLINE_ANTEIL = 0.5;       // Anteil des geschätzten Ertrags, den man offline bekommt

// Schaden am Tor je Gegnerart
export function torSchaden(g) {
  if (g.boss) return 10;
  if (g.art === 'troll') return 3;
  return 1;
}

export function lebenInWelle(rel, welle) { return BASIS_LEBEN * rel * Math.pow(LEBEN_FAKTOR, welle - 1); }
export function goldInWelle(rel, welle) { return Math.max(1, Math.round(BASIS_GOLD * rel * Math.pow(GOLD_FAKTOR, welle - 1))); }
export function wellenBonus(welle) { return Math.round(5 + welle * 2 * Math.pow(1.04, welle)); }

// Zusammensetzung einer Welle: Liste von { id, nach } (nach = Sekunden nach dem vorigen Gegner).
// Deterministisch je Welle (kleiner Zufallsgenerator mit der Welle als Samen).
export function welleZusammensetzung(welle) {
  let s = (welle * 2654435761) >>> 0;
  const zufall = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // Gewichte der Arten in Abhängigkeit von der Welle
  const arten = [
    { id: 'ork_spaeher', ab: 1, gewicht: w => Math.max(1, 6 - w * 0.25) },
    { id: 'ork_krieger', ab: 2, gewicht: w => 3 + w * 0.1 },
    { id: 'ork_schild', ab: 4, gewicht: w => 1.5 + w * 0.08 },
    { id: 'troll_hoehle', ab: 6, gewicht: w => 0.8 + w * 0.05 },
    { id: 'ork_hauptmann', ab: 8, gewicht: w => 0.6 + w * 0.03 },
    { id: 'troll_stein', ab: 12, gewicht: w => 0.6 + w * 0.04 },
    { id: 'troll_panzer', ab: 18, gewicht: w => 0.5 + w * 0.03 },
  ].filter(a => welle >= a.ab);

  const anzahl = Math.min(32, Math.round(6 + welle * 0.7));
  const liste = [];
  const summe = arten.reduce((n, a) => n + a.gewicht(welle), 0);
  for (let i = 0; i < anzahl; i++) {
    let r = zufall() * summe, wahl = arten[0];
    for (const a of arten) { r -= a.gewicht(welle); if (r <= 0) { wahl = a; break; } }
    liste.push(wahl.id);
  }
  // Trolle eher hinten, damit die Welle mit Orks beginnt
  liste.sort((a, b) => (a.startsWith('troll') ? 1 : 0) - (b.startsWith('troll') ? 1 : 0));
  // Bosswelle: der Häuptling kommt zum Schluss
  if (welle % 10 === 0) liste.push('troll_haeuptling');

  return liste.map((id, i) => ({ id, nach: i === 0 ? 0 : (id.startsWith('troll') ? 1.5 : 0.75) + zufall() * 0.5 }));
}

export function istBossWelle(welle) { return welle % 10 === 0; }

// Gold schön kurz: 1.234 → „1,2 Tsd.“
export function zahl(n) {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('de-DE');
  const stufen = [[1e12, 'Bio.'], [1e9, 'Mrd.'], [1e6, 'Mio.'], [1e3, 'Tsd.']];
  for (const [g, s] of stufen) if (n >= g) return (n / g).toLocaleString('de-DE', { maximumFractionDigits: n / g < 100 ? 1 : 0 }) + ' ' + s;
  return String(n);
}
