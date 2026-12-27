// Grenzwacht – Spielregeln der Demo: Wellen, Gold, Ausbau, Tor, Pfeilhagel, Speichern, Statistik.
// Kein three.js, kein Browser. Alle Zahlen stehen in werte.js. Bewegung und Treffer rechnet der KERN.
//
//   const L = erzeugeLogik({ werte: WERTE, zufall, speicher });        // alles freiwillig; speicher = { lies(), schreibe(text), loesche() }
//
// Lesen    L.zustand { welle, phase, gold, torLeben, torMax, plaetze[4], hagel, gegner: { uebrig, gesamt, lebend }, pauseRest, fruehBonus,
//          automatik, endlos, siegWelle, ende, statistik }   – bleibt immer dasselbe Objekt; nur lesen, nie beschreiben
//            welle: die laufende Welle, in der Pause die nächste · plaetze[i]: null | { grad, stufe, zielwahl }
//            hagel: { rest, dauer (Abklingzeit), radius, anzahl, schaden (je Pfeil), regen (so lange fällt er) }
//          L.schuetze(p) → null | { grad, stufe, titel, schaden, takt, reichweite, krit, kritFaktor, zielwahl, preis }
//          L.naechster(p) → Werte nach dem nächsten Kauf (auch für leere Plätze) oder null · L.preis(p) → Gold oder null ab Grad 9
//          L.bezahlbar(p) → true/false · L.platzInfo(p) → { name, hinweis, reichweite } · L.leben(id) → null | { leben, max }
//          L.vorschau() → { welle, titel, anzahl, boss, elite, arten: [{ art, name, anzahl, leben, hinweis, neu }] }
//          L.statistikText() · L.geladen: 'neu' | 'geladen' | 'unlesbar' · L.speicherOk
// Handeln  (true/false) starteWelle() kaufe(p) verbessere(p) zielwahl(p, art) hagel() automatik(b) neuesSpiel() endlos() zurueckfallen() speichern()
// Kern     L.update(dt, echt?) · L.schuss(p) → null | { schaden, krit, quelle }: beim Loslassen rufen, würfelt den kritischen Treffer
//          L.schaden(id, menge, { krit, quelle }) → Restleben (quelle: Platz 0–3 oder 'hagel') · L.torSchlag(id)
// L.auf(name, fn) → Funktion zum Abmelden. Ereignisse:
//   neu { grund: 'neu'|'rueckfall'|'endlos' }   Feld räumen, alles aus L.zustand neu aufbauen
//   gegner { id, art, name, leben, tempo, groesse, quer, bruellt, boss, gold }   tot { id, gold, art, quelle, verschollen }
//   welleStart { welle, anzahl, titel }   welleEnde { welle, bonus (alles zusammen), lohn, zins, repariert }
//   tor { leben, max, schaden, id }   gold { gold, plus, grund, id? }   stufe { platz, stufe, grad, wechsel (neue Figur), neu (neuer Schütze) }
//   (endlos() baut das Tor wieder ganz auf und meldet tor)
//   sieg { welle }   niederlage { welle, grund, tipp }
import { WERTE, SPEICHER_SCHLUESSEL, SPEICHER_VERSION } from './werte.js';

const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
const ganz = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, zahl = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
// Eigener Zufall je Welle aus der Saat der Partie: Dadurch bringt ein geladener Spielstand genau dieselbe Welle
function wuerfel(...teile) {
  let s = 2166136261; for (const t of teile) { s = Math.imul(s ^ (t >>> 0), 16777619); s ^= s >>> 13; }
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const PLATZZAHL = 4, MAX_WELLE = 9999, MAX_EINTRAEGE = 80, NAMEN = ['P1', 'P2', 'P3', 'P4'];

export function erzeugeLogik({ werte = WERTE, zufall = Math.random, speicher = null } = {}) {
  const W = werte.WERTE ?? werte, HG = W.grade.length, hoerer = new Map(), feld = new Map();
  let saat = 1, versuch = 1, nummer = 0, plan = [], naechste = 0, uhr = 0, still = 0, krit = Math.random, eintrag = null, sicherung = null, speicherOk = !!speicher;

  const Z = { welle: 1, phase: 'pause', gold: 0, torLeben: 0, torMax: W.tor.leben, plaetze: Array(PLATZZAHL).fill(null),
    hagel: { rest: 0, dauer: W.hagel.dauer, radius: W.hagel.radius, anzahl: W.hagel.anzahl, schaden: W.hagel.schaden, regen: W.hagel.regen },
    gegner: { uebrig: 0, gesamt: 0, lebend: 0 }, pauseRest: null, fruehBonus: 0, automatik: false, endlos: false, siegWelle: W.siegWelle, ende: null, statistik: null };

  // ---------- Ereignisse ----------
  function auf(name, fn) { if (!hoerer.has(name)) hoerer.set(name, new Set()); hoerer.get(name).add(fn); return () => hoerer.get(name).delete(fn); }
  function melde(name, d = {}) { for (const fn of [...(hoerer.get(name) ?? [])]) { try { fn(d); } catch (e) { console.error(`Grenzwacht: Fehler beim Ereignis „${name}“`, e); } } }

  // ---------- Werte ----------
  const lebenFaktor = w => W.lebenWachstum ** (Math.min(w, W.siegWelle) - 1) * W.endlos.lebenWachstum ** Math.max(0, w - W.siegWelle);
  const lebenVon = (art, w) => Math.round(W.basisLeben * W.gegner[art].leben * lebenFaktor(w));
  const goldVon = (art, w) => Math.max(1, Math.round(W.basisGold * W.gegner[art].gold * W.goldWachstum ** (w - 1)));
  const hagelSchaden = w => Math.round(W.hagel.schaden * W.hagel.wachstum ** (w - 1) * 10) / 10;
  const gueltig = p => ganz(p, 0, PLATZZAHL - 1), anzahlSchuetzen = () => Z.plaetze.filter(Boolean).length;
  function gradWerte(p, grad) {
    const g = W.grade[grad - 1], b = W.plaetze[p];
    return { grad, stufe: g.stufe, titel: W.stufenNamen[g.stufe - 1], schaden: Math.round(g.schaden * b.schaden), takt: g.takt, reichweite: +(g.reichweite + b.reichweite).toFixed(2), krit: g.krit, kritFaktor: W.kritFaktor };
  }
  const preis = p => !gueltig(p) ? null : !Z.plaetze[p] ? W.platzPreis[Math.min(anzahlSchuetzen(), W.platzPreis.length - 1)] : Z.plaetze[p].grad >= HG ? null : W.grade[Z.plaetze[p].grad].kosten;
  const schuetze = p => gueltig(p) && Z.plaetze[p] ? { ...gradWerte(p, Z.plaetze[p].grad), zielwahl: Z.plaetze[p].zielwahl, preis: preis(p) } : null;
  const naechster = p => !gueltig(p) ? null : !Z.plaetze[p] ? gradWerte(p, 1) : Z.plaetze[p].grad >= HG ? null : gradWerte(p, Z.plaetze[p].grad + 1);
  const spielbar = () => Z.phase === 'pause' || Z.phase === 'welle';
  const bezahlbar = p => { const n = preis(p); return n !== null && spielbar() && Z.gold >= n; };

  // ---------- Wellen ----------
  function trupps(w) {
    if (w <= W.wellen.length) return W.wellen[w - 1].trupps;
    const E = W.endlos, n = W.wellen.length - E.abWelle + 1, runde = Math.floor((w - E.abWelle) / n), vorlage = W.wellen[E.abWelle - 1 + (w - E.abWelle) % n].trupps;
    let gesamt = 0; const mal = 1 + E.mehrJeRunde * runde;
    return vorlage.map(t => ({ nach: t.nach, gegner: Object.fromEntries(Object.entries(t.gegner).map(([a, k]) => { const m = W.gegner[a].boss ? k : Math.round(k * mal), r = klemme(m, 0, E.hoechstens - gesamt); gesamt += r; return [a, r]; })) }));
  }
  const titel = w => w <= W.wellen.length ? W.wellen[w - 1].titel : W.wellen[W.endlos.abWelle - 1 + (w - W.endlos.abWelle) % (W.wellen.length - W.endlos.abWelle + 1)].titel;
  function zaehle(w) { const n = {}; for (const t of trupps(w)) for (const [a, k] of Object.entries(t.gegner)) if (k > 0) n[a] = (n[a] ?? 0) + k; return n; }
  function vorschau() {
    const w = Z.phase === 'pause' ? Z.welle : Z.phase === 'niederlage' ? Math.max(1, Z.welle - W.rueckfall.wellen) : Z.welle + 1, n = zaehle(w), frueher = new Set(); for (let i = 1; i < Math.min(w, W.wellen.length + 1); i++) Object.keys(zaehle(i)).forEach(a => frueher.add(a));
    const arten = Object.entries(n).map(([art, anzahl]) => ({ art, name: anzahl > 1 ? W.gegner[art].mehrzahl : W.gegner[art].name, anzahl, leben: lebenVon(art, w), hinweis: W.gegner[art].hinweis, neu: !frueher.has(art) }));
    return { welle: w, titel: titel(w), anzahl: arten.reduce((s, a) => s + a.anzahl, 0), boss: !!n.anfuehrer, elite: !!n.elite, arten };
  }
  function macheplan(w) {
    const r = wuerfel(saat, w, versuch), aus = [], S = W.streuung, st = n => 1 + (r() * 2 - 1) * n; let t = 0;
    for (const tr of trupps(w)) {
      t += tr.nach; let i = 0, dreh = Math.floor(r() * 3);
      for (const [art, k] of Object.entries(tr.gegner)) for (let j = 0; j < k; j++, i++) {
        const G = W.gegner[art]; if (i) t += G.abstand * (0.85 + 0.3 * r());
        const bahn = ((i + dreh) % 3 - 1) * 0.42 + (r() - 0.5) * 0.28;                                   // drei Bahnen im Wechsel, damit niemand auf einem anderen erscheint
        aus.push({ t, art, quer: +(G.boss ? 0 : klemme(bahn, -S.quer, S.quer)).toFixed(3), tempo: +(G.tempo * st(S.tempo)).toFixed(3), groesse: +(G.groesse * st(S.groesse)).toFixed(3) });
      }
    }
    return aus;
  }
  function erscheine(e) {
    const id = ++nummer, G = W.gegner[e.art], leben = lebenVon(e.art, Z.welle), g = { id, art: e.art, leben, max: leben, gold: goldVon(e.art, Z.welle), tor: G.tor, amTor: false };
    feld.set(id, g); melde('gegner', { id, art: e.art, name: G.name, leben, tempo: e.tempo, groesse: e.groesse, quer: e.quer, bruellt: !!G.bruellt, boss: !!G.boss, gold: g.gold });
  }
  const zaehler = () => { Z.gegner.lebend = feld.size; Z.gegner.gesamt = plan.length; Z.gegner.uebrig = Z.phase === 'welle' ? feld.size + plan.length - naechste : 0; };

  // ---------- Gold ----------
  function gib(n, grund, mehr) { if (!n) return; Z.gold += n; const s = Z.statistik.gold; s[grund] = (s[grund] ?? 0) + n; if (eintrag && n > 0) eintrag.verdient += n; melde('gold', { gold: Z.gold, plus: n, grund, ...mehr }); }
  function zahle(n, platz, grad) {
    Z.gold -= n; Z.statistik.gold.ausgegeben += n; Z.statistik.kaeufe.push({ zeit: Math.round(Z.statistik.zeit), welle: Z.welle, platz, grad, preis: n });
    if (Z.statistik.kaeufe.length > MAX_EINTRAEGE) Z.statistik.kaeufe.shift(); melde('gold', { gold: Z.gold, plus: -n, grund: 'ausbau', platz });
  }

  // ---------- Handeln ----------
  function starteWelle() {
    if (Z.phase !== 'pause') return false;
    sichere(); const S = Z.statistik, gerufen = Z.pauseRest !== null && Z.pauseRest > 0 && Z.fruehBonus > 0 ? Z.fruehBonus : 0;
    Z.phase = 'welle'; Z.pauseRest = null; Z.fruehBonus = 0; plan = macheplan(Z.welle); naechste = 0; uhr = 0; still = 0; feld.clear(); krit = wuerfel(saat, Z.welle, versuch, 77);
    Z.hagel.schaden = hagelSchaden(Z.welle);
    eintrag = { welle: Z.welle, versuch, dauer: 0, gold: Z.gold, verdient: 0, frueh: gerufen, tor: Math.round(Z.torLeben), torEnde: null, schuetzen: Z.plaetze.map(p => p ? p.grad : 0), gefallen: 0, amTor: 0, schaden: [0, 0, 0, 0], hagel: 0, schuesse: 0, treffer: 0, ergebnis: 'laeuft' };
    S.wellen.push(eintrag); if (S.wellen.length > MAX_EINTRAEGE) S.wellen.shift(); S.hoechsteWelle = Math.max(S.hoechsteWelle, Z.welle); zaehler();
    if (gerufen) { S.gerufen++; gib(gerufen, 'frueh'); } melde('welleStart', { welle: Z.welle, anzahl: plan.length, titel: titel(Z.welle) }); schreibe(); return true;
  }
  function kaufe(p) {
    if (!gueltig(p) || Z.plaetze[p] || !bezahlbar(p)) return false; const n = preis(p);
    Z.plaetze[p] = { grad: 1, stufe: 1, zielwahl: W.zielwahlStart }; zahle(n, p, 1); melde('stufe', { platz: p, stufe: 1, grad: 1, wechsel: true, neu: true }); nachKauf(); return true;
  }
  function verbessere(p) {
    if (!gueltig(p) || !Z.plaetze[p] || !bezahlbar(p)) return false; const n = preis(p), s = Z.plaetze[p], alt = s.stufe;
    s.grad++; s.stufe = W.grade[s.grad - 1].stufe; zahle(n, p, s.grad); melde('stufe', { platz: p, stufe: s.stufe, grad: s.grad, wechsel: s.stufe !== alt, neu: false }); nachKauf(); return true;
  }
  const nachKauf = () => { if (Z.phase === 'pause') { sichere(); schreibe(); } };
  function zielwahl(p, art) { if (!gueltig(p) || !Z.plaetze[p] || !Object.hasOwn(W.zielwahl, art)) return false; Z.plaetze[p].zielwahl = art; nachKauf(); return true; }
  function hagel() { if (Z.phase !== 'welle' || Z.hagel.rest > 0 || !feld.size) return false; Z.hagel.rest = Z.hagel.dauer; Z.statistik.hagel.anzahl++; melde('hagel', { ...Z.hagel }); return true; }
  function automatik(b) { Z.automatik = !!b; if (b && Z.phase === 'pause' && Z.pauseRest === null && !ersteWelle()) { Z.pauseRest = W.pause.automatikNach; } nachKauf(); return true; }
  const ersteWelle = () => !Z.statistik.wellen.length;

  // ---------- Kampf ----------
  function schuss(p) {
    const s = schuetze(p); if (!s) return null; const k = krit() < s.krit; Z.statistik.schuesse[p]++; if (eintrag && Z.phase === 'welle') eintrag.schuesse++;
    return { schaden: Math.round(s.schaden * (k ? s.kritFaktor : 1)), krit: k, quelle: p };
  }
  function schaden(id, menge, { krit: k = false, quelle = null } = {}) {
    const g = feld.get(id); if (!g || Z.phase !== 'welle' || !(menge > 0)) return g ? g.leben : 0;
    const n = Math.min(g.leben, menge), S = Z.statistik; g.leben = Math.max(0, g.leben - menge); still = 0;
    if (gueltig(quelle)) { S.schaden[quelle] += n; S.treffer[quelle]++; if (k) S.krit[quelle]++; eintrag.schaden[quelle] += n; eintrag.treffer++; if (g.leben <= 0) S.gefallenDurch[quelle]++; }
    else if (quelle === 'hagel') { S.hagel.schaden += n; S.hagel.treffer++; eintrag.hagel += n; if (g.leben <= 0) S.hagel.gefallen++; }
    if (g.leben <= 0) falle(g, quelle); return g.leben;
  }
  function falle(g, quelle, verschollen = false) {
    feld.delete(g.id); g.leben = 0; if (!verschollen) { eintrag.gefallen++; Z.statistik.gefallen[g.art] = (Z.statistik.gefallen[g.art] ?? 0) + 1; } zaehler();
    if (!verschollen) gib(g.gold, 'gegner', { id: g.id }); melde('tot', { id: g.id, gold: verschollen ? 0 : g.gold, art: g.art, quelle, verschollen });
  }
  function torSchlag(id) {
    const g = feld.get(id); if (!g || Z.phase !== 'welle') return false; const n = Math.min(Z.torLeben, g.tor); still = 0;
    if (!g.amTor) { g.amTor = true; eintrag.amTor++; } Z.torLeben -= n; Z.statistik.torSchaden[g.art] = (Z.statistik.torSchaden[g.art] ?? 0) + n; eintrag.torSchaden ??= {}; eintrag.torSchaden[g.art] = (eintrag.torSchaden[g.art] ?? 0) + n;
    melde('tor', { leben: Z.torLeben, max: Z.torMax, schaden: n, id }); if (Z.torLeben <= 0) verloren(); return true;
  }

  function welleVorbei() {
    const S = Z.statistik, w = Z.welle, lohn = W.wellenBonus.basis + W.wellenBonus.jeWelle * w, zins = Math.min(W.zins.hoechstens, Math.floor(Z.gold * W.zins.satz)), vorher = Z.torLeben;
    Z.torLeben = Math.min(Z.torMax, Z.torLeben + Math.round(Z.torMax * W.tor.reparaturJeWelle)); const repariert = Z.torLeben - vorher, sieg = w === W.siegWelle && !Z.endlos;
    Object.assign(eintrag, { torEnde: Math.round(vorher), ergebnis: 'geschafft' }); gib(lohn, 'wellen'); gib(zins, 'zins'); eintrag = null; versuch = 1;
    Z.phase = sieg ? 'sieg' : 'pause'; if (!sieg) naechstePause(w + 1); else { Z.ende = { art: 'sieg', welle: w }; S.ergebnis = `Sieg in Welle ${w}`; }
    plan = []; naechste = 0; if (W.hagel.nachWelleBereit) Z.hagel.rest = 0; zaehler();
    if (repariert > 0) melde('tor', { leben: Z.torLeben, max: Z.torMax, schaden: 0, id: null });
    melde('welleEnde', { welle: w, bonus: lohn + zins, lohn, zins, repariert });
    if (sieg) melde('sieg', { welle: w }); sichere(); schreibe();
  }
  function naechstePause(w) { Z.welle = Math.min(MAX_WELLE, w); Z.pauseRest = W.pause.dauer; Z.hagel.schaden = hagelSchaden(Z.welle); bonusRechnen(); }
  const bonusRechnen = () => { Z.fruehBonus = Z.pauseRest === null ? 0 : Math.round(Z.pauseRest * W.frueh.goldJeSekunde); };

  const anteile = o => Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]);
  function verloren() {
    const S = Z.statistik, [art, n] = anteile(eintrag.torSchaden)[0], alles = anteile(eintrag.torSchaden).reduce((s, a) => s + a[1], 0), uebrig = feld.size + plan.length - naechste;
    const grund = `Tor gefallen in Welle ${Z.welle} nach ${Math.round(eintrag.dauer)} s: ${Math.round(n / alles * 100)} % des Schadens durch ${W.gegner[art].mehrzahl}, ${uebrig} Gegner übrig, Tor zu Beginn der Welle bei ${Math.round(eintrag.tor / Z.torMax * 100)} %.`;
    const billig = Math.min(...Z.plaetze.map((_, p) => preis(p) ?? Infinity)), frei = Z.plaetze.findIndex(p => !p), schwach = Z.plaetze.filter(Boolean).every(s => s.grad <= 2);
    const tipp = Z.gold >= billig ? `Du hattest noch ${Z.gold} Gold. Ausbauen geht auch mitten in der Welle.` : S.hagel.anzahl === 0 ? 'Der Pfeilhagel war noch nie im Einsatz. Er trifft dichte Gruppen am besten.' : Z.hagel.rest <= 0 && eintrag.hagel === 0 ? 'Der Pfeilhagel war bereit. Am Tor stehen die Gegner still, dort trifft er sicher.'
      : schwach ? 'Verbessere deine Schützen: Ab Grad 4 schießen sie deutlich stärker, schneller und weiter.' : frei >= 0 ? `Platz ${NAMEN[frei]} (${W.plaetze[frei].name}) ist noch frei. Mehr Schützen treffen die Gegner früher.` : `Gegen ${W.gegner[art].mehrzahl} hilft ein stark ausgebauter Schütze mit dem Ziel „${art === 'laeufer' ? W.zielwahl.schwaechster : W.zielwahl.staerkster}“.`;
    Object.assign(eintrag, { torEnde: 0, ergebnis: 'verloren' }); S.niederlagen++; S.ergebnis = `Niederlage in Welle ${Z.welle}`; S.gruende.push(grund); if (S.gruende.length > 20) S.gruende.shift();
    Z.phase = 'niederlage'; Z.ende = { art: 'niederlage', welle: Z.welle, grund, tipp }; eintrag = null; zaehler();
    if (sicherung) { sicherung.versuch = versuch + 1; sicherung.statistik = kopie(S); schreibe(); }                                 // Neu geladen wird vor der verlorenen Welle, die Statistik kennt die Niederlage
    melde('niederlage', { welle: Z.welle, grund, tipp });
  }

  function update(dt, echt = dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return; const S = Z.statistik, H = Z.hagel; if (!spielbar()) return;
    S.zeit += dt; if (echt > 0 && Number.isFinite(echt)) S.echt += echt;
    if (Z.phase === 'pause') {
      S.pause += dt; H.rest = Math.max(0, H.rest - dt); if (Z.pauseRest === null) return; Z.pauseRest = Math.max(0, Z.pauseRest - dt); bonusRechnen();
      if (Z.pauseRest <= 0) { Z.pauseRest = null; if (Z.automatik) starteWelle(); } return;
    }
    H.rest = Math.max(0, H.rest - dt); uhr += dt; still += dt; eintrag.dauer += dt;
    while (naechste < plan.length && plan[naechste].t <= uhr) { if (feld.size >= W.hoechstensGleichzeitig) { uhr = plan[naechste].t; break; } erscheine(plan[naechste++]); zaehler(); if (Z.phase !== 'welle') return; }
    if (naechste >= plan.length && still > W.festgefahren) for (const g of [...feld.values()]) falle(g, null, true);         // Notausgang: niemand trifft mehr, niemand schlägt mehr
    if (naechste >= plan.length && !feld.size) welleVorbei();
  }

  // ---------- Neubeginn, Rückfall, Endlos ----------
  const leereStatistik = () => ({ werte: W.stand, saat, zeit: 0, echt: 0, pause: 0, ergebnis: 'läuft', hoechsteWelle: 0, niederlagen: 0, rueckfaelle: 0, gerufen: 0, gruende: [], wellen: [], kaeufe: [],
    gold: { gegner: 0, wellen: 0, zins: 0, frueh: 0, ausgegeben: 0 }, schaden: [0, 0, 0, 0], schuesse: [0, 0, 0, 0], treffer: [0, 0, 0, 0], krit: [0, 0, 0, 0], gefallenDurch: [0, 0, 0, 0], gefallen: {}, torSchaden: {}, hagel: { anzahl: 0, treffer: 0, schaden: 0, gefallen: 0 } });
  function raeume() { feld.clear(); plan = []; naechste = 0; uhr = 0; eintrag = null; Z.ende = null; Z.phase = 'pause'; Z.pauseRest = null; Z.fruehBonus = 0; }
  function beginne() {
    raeume(); saat = Math.floor(zufall() * 4294967296) >>> 0; versuch = 1; Z.welle = 1; Z.gold = W.start.gold; Z.torMax = Z.torLeben = W.tor.leben; Z.endlos = false; Z.hagel.rest = W.hagel.startRest; Z.hagel.schaden = hagelSchaden(1);
    for (let p = 0; p < PLATZZAHL; p++) Z.plaetze[p] = p === W.start.schuetze ? { grad: 1, stufe: 1, zielwahl: W.zielwahlStart } : null; Z.statistik = leereStatistik(); zaehler(); sichere();
  }
  function neuesSpiel() { beginne(); schreibe(); melde('neu', { grund: 'neu' }); return true; }
  function zurueckfallen() {
    if (Z.phase !== 'niederlage') return false; const w = Math.max(1, Z.welle - W.rueckfall.wellen); raeume(); Z.welle = w; Z.torLeben = Z.torMax; Z.hagel.rest = 0; Z.hagel.schaden = hagelSchaden(w); versuch++; Z.statistik.rueckfaelle++; Z.statistik.ergebnis = 'läuft';
    zaehler(); sichere(); schreibe(); melde('neu', { grund: 'rueckfall' }); return true;
  }
  function endlos() { if (Z.phase !== 'sieg') return false; Z.phase = 'pause'; Z.endlos = true; Z.ende = null; Z.torLeben = Z.torMax; naechstePause(Z.welle + 1); melde('tor', { leben: Z.torLeben, max: Z.torMax, schaden: 0, id: null }); sichere(); schreibe(); melde('neu', { grund: 'endlos' }); return true; }

  // ---------- Speichern ----------
  // Gesichert wird immer der Stand der Pause: Wer mitten in der Welle geht, beginnt sie später neu, mit Gold und Ausbau von davor
  const kopie = o => JSON.parse(JSON.stringify(o));
  function sichere() {
    const sieg = Z.phase === 'sieg'; if (Z.phase !== 'pause' && !sieg) return;
    sicherung = { spiel: SPEICHER_SCHLUESSEL, version: SPEICHER_VERSION, saat, versuch, welle: Z.welle + (sieg ? 1 : 0), gold: Z.gold, torLeben: sieg ? Z.torMax : Z.torLeben, endlos: Z.endlos || sieg, automatik: Z.automatik, pauseRest: sieg ? W.pause.dauer : Z.pauseRest,
      hagelRest: Z.hagel.rest, plaetze: Z.plaetze.map(p => p && { grad: p.grad, zielwahl: p.zielwahl }), statistik: kopie(Z.statistik) };
  }
  function schreibe() { if (!speicher || !sicherung) return false; try { sicherung.automatik = Z.automatik; const ok = speicher.schreibe(JSON.stringify(sicherung)); return speicherOk = ok !== false; } catch { return speicherOk = false; } }
  const speichern = () => { sichere(); return schreibe(); };
  function lade() {
    if (!speicher) return 'neu'; let text; try { text = speicher.lies(); } catch { speicherOk = false; return 'neu'; } if (text === null || text === undefined || text === '') return 'neu';
    let d; try { d = JSON.parse(text); } catch { return 'unlesbar'; } if (!gueltigerStand(d)) return 'unlesbar';
    raeume(); saat = d.saat; versuch = d.versuch; Z.welle = d.welle; Z.gold = d.gold; Z.torMax = W.tor.leben; Z.torLeben = Math.min(d.torLeben, Z.torMax); Z.endlos = d.endlos; Z.automatik = d.automatik; Z.pauseRest = d.pauseRest; Z.hagel.rest = Math.min(d.hagelRest, W.hagel.dauer); Z.hagel.schaden = hagelSchaden(d.welle);
    for (let p = 0; p < PLATZZAHL; p++) { const s = d.plaetze[p]; Z.plaetze[p] = s ? { grad: s.grad, stufe: W.grade[s.grad - 1].stufe, zielwahl: s.zielwahl } : null; }
    Z.statistik = d.statistik; bonusRechnen(); zaehler(); sichere(); return 'geladen';
  }
  // Jedes Feld prüfen: Ein beschädigter oder von Hand geänderter Stand darf nie zu einem Fehler mitten im Spiel führen
  function gueltigerStand(d) {
    try {
      const gleich = (a, b) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && a !== null, liste = (l, pruef) => Array.isArray(l) && l.length <= MAX_EINTRAEGE && l.every(pruef), vier = l => liste(l, v => zahl(v, 0, 1e12)) && l.length === PLATZZAHL, summen = o => o && typeof o === 'object' && Object.values(o).every(v => zahl(v, -1e12, 1e12));
      if (!d || d.spiel !== SPEICHER_SCHLUESSEL || d.version !== SPEICHER_VERSION) return false;
      if (!ganz(d.saat, 0, 4294967295) || !ganz(d.versuch, 1, 1e6) || !ganz(d.welle, 1, MAX_WELLE) || !ganz(d.gold, 0, 1e12) || !zahl(d.torLeben, 1, 1e9) || !zahl(d.hagelRest, 0, 1e6) || typeof d.endlos !== 'boolean' || typeof d.automatik !== 'boolean') return false;
      if (d.pauseRest !== null && !zahl(d.pauseRest, 0, 3600)) return false; if (d.welle > W.siegWelle && !d.endlos) return false;
      if (!Array.isArray(d.plaetze) || d.plaetze.length !== PLATZZAHL || !d.plaetze.some(Boolean) || !d.plaetze.every(s => s === null || (s && ganz(s.grad, 1, HG) && typeof s.zielwahl === 'string' && Object.hasOwn(W.zielwahl, s.zielwahl)))) return false;
      const S = d.statistik, M = leereStatistik(); if (!S || !Object.keys(M).every(k => k in S && gleich(S[k], M[k]))) return false;
      return ['schaden', 'schuesse', 'treffer', 'krit', 'gefallenDurch'].every(k => vier(S[k])) && ['gold', 'gefallen', 'torSchaden', 'hagel'].every(k => summen(S[k])) && Object.keys(M.gold).every(k => k in S.gold) && Object.keys(M.hagel).every(k => k in S.hagel) && ['zeit', 'echt', 'pause'].every(k => zahl(S[k], 0, 1e12))
        && liste(S.gruende, g => typeof g === 'string') && liste(S.kaeufe, k => k && ganz(k.platz, 0, 3) && ganz(k.grad, 1, HG) && zahl(k.preis, 0, 1e9) && zahl(k.zeit, 0, 1e12) && ganz(k.welle, 1, MAX_WELLE)) && liste(S.wellen, w => w && ganz(w.welle, 1, MAX_WELLE) && vier(w.schaden) && vier(w.schuetzen) && ['dauer', 'gold', 'verdient', 'tor', 'gefallen', 'amTor', 'hagel', 'schuesse', 'treffer'].every(k => zahl(w[k], 0, 1e12)));
    } catch { return false; }
  }

  // ---------- Statistik als Text ----------
  function statistikText() {
    const S = Z.statistik, z = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, pz = (a, b) => b > 0 ? Math.round(a / b * 100) + ' %' : '–', alles = S.schaden.reduce((a, b) => a + b, 0) + S.hagel.schaden, sp = (v, n) => String(v).padStart(n), aus = [];
    aus.push('Grenzwacht – Spieltest', `Ergebnis: ${S.ergebnis} · höchste Welle ${S.hoechsteWelle} · Niederlagen ${S.niederlagen} · Rückfälle ${S.rueckfaelle}`, `Spielzeit ${z(S.zeit)} (davon Pausen ${z(S.pause)}) · echte Zeit ${z(S.echt)} · Tor ${Math.round(Z.torLeben)}/${Z.torMax} · Gold ${Z.gold}`, `Werte ${S.werte} · Saat ${S.saat}`);
    for (const g of S.gruende) aus.push('Grund: ' + g);
    aus.push('', 'Welle  Zeit  Gold  Verdient  Tor vorher>nachher  Am Tor  Gefallen  Schüsse/Treffer  Schützen (Grade)  Ergebnis');
    for (const w of S.wellen) aus.push(`${sp(w.welle, 5)} ${sp(z(w.dauer), 5)} ${sp(w.gold, 5)} ${sp(w.verdient, 9)} ${sp(`${w.tor}>${w.torEnde ?? '?'}`, 19)} ${sp(w.amTor, 7)} ${sp(w.gefallen, 9)} ${sp(`${w.schuesse}/${w.treffer}`, 16)}  ${w.schuetzen.map(g => g || '-').join(' ').padEnd(16)}  ${w.ergebnis === 'laeuft' ? 'läuft' : w.ergebnis}${w.versuch > 1 ? ` (Versuch ${w.versuch})` : ''}${w.frueh ? ` (früh gerufen +${w.frueh})` : ''}`);
    aus.push('', 'Schaden je Platz: ' + S.schaden.map((n, p) => `${NAMEN[p]} ${Math.round(n)} (${pz(n, alles)}, ${S.gefallenDurch[p]} gefallen, ${pz(S.treffer[p], S.schuesse[p])} getroffen${Z.plaetze[p] ? `, Grad ${Z.plaetze[p].grad}, Ziel ${W.zielwahl[Z.plaetze[p].zielwahl]}` : ''})`).join(' · '));
    aus.push(`Pfeilhagel: ${S.hagel.anzahl}-mal, Schaden ${Math.round(S.hagel.schaden)} (${pz(S.hagel.schaden, alles)}), ${S.hagel.gefallen} gefallen`);
    aus.push('Torschaden: ' + (anteile(S.torSchaden).map(([a, n]) => `${W.gegner[a]?.mehrzahl ?? a} ${Math.round(n)}`).join(' · ') || 'keiner'), 'Gefallen: ' + (anteile(S.gefallen).map(([a, n]) => `${W.gegner[a]?.mehrzahl ?? a} ${n}`).join(' · ') || 'keiner'));
    aus.push(`Gold: Gegner ${S.gold.gegner} · Wellen ${S.gold.wellen} · Zins ${S.gold.zins} · Früh gerufen ${S.gold.frueh} · Ausgegeben ${S.gold.ausgegeben}`);
    aus.push('Käufe: ' + (S.kaeufe.map(k => `${z(k.zeit)} W${k.welle} ${NAMEN[k.platz]}→${k.grad} (${k.preis})`).join(', ') || 'keine')); return aus.join('\n');
  }

  // ---------- Start ----------
  beginne(); const geladen = lade(); if (geladen === 'unlesbar') schreibe();
  return { zustand: Z, geladen, get speicherOk() { return speicherOk; }, schuetze, naechster, preis, bezahlbar, platzInfo: p => gueltig(p) ? { ...W.plaetze[p] } : null, vorschau, leben: id => { const g = feld.get(id); return g ? { leben: g.leben, max: g.max } : null; },
    starteWelle, kaufe, verbessere, zielwahl, hagel, automatik, neuesSpiel, endlos, zurueckfallen, speichern, update, schuss, schaden, torSchlag, auf, statistikText };
}
