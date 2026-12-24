// Schach 1.1 – Oberfläche (2D oder 3D-Brett): Brett, Bedienung (Tippen und Ziehen), Computergegner, Speicherstand.
import { Stellung, stellungAus, START_FEN, BAUER, SPRINGER, LAEUFER, TURM, DAME, KOENIG,
  zugVon, zugNach, zugUmw, zugFlags, F_SCHLAG, feldName } from './chess.js';
import { figurSvg, AVATARE } from './figuren.js';

const $ = id => document.getElementById(id);
const SPEICHER = 'schach-v1';

// ---------- Computergegner ----------
const BOTS = {
  800: { elo: 800, name: 'Kalle Kiesel', avatar: 'kalle',
    satz: 'Spielt fröhlich drauflos – und lässt gern mal eine Figur stehen.',
    remisJa: 'Puh, ja gerne! Das wurde mir zu brenzlig.', remisNein: 'Nö! Ich hab doch gerade so viel Spaß.',
    sieg: 'Hui, gewonnen! Hätte ich selbst nicht gedacht.', niederlage: 'Ach Mensch! Revanche?', remis: 'Unentschieden – auch nicht schlecht!' },
  1000: { elo: 1000, name: 'Greta Gambit', avatar: 'greta',
    satz: 'Liebt schnelle Angriffe, rechnet aber nicht immer bis zum Ende.',
    remisJa: 'Na gut, Remis. Aber nächstes Mal greife ich früher an!', remisNein: 'Remis? Jetzt wird es doch erst spannend!',
    sieg: 'Angriff ist die beste Verteidigung!', niederlage: 'Gut gespielt. Nächstes Mal opfere ich mehr!', remis: 'Ein ehrliches Remis.' },
  1200: { elo: 1200, name: 'Professor Falk', avatar: 'falk',
    satz: 'Ruhig, gründlich und schwer zu überlisten – aber nicht unfehlbar.',
    remisJa: 'Ich nehme an. Die Stellung gibt nicht mehr her.', remisNein: 'Ich spiele lieber weiter, danke.',
    sieg: 'Eine lehrreiche Partie. Schau dir die Züge noch einmal an.', niederlage: 'Bemerkenswert. Meinen Glückwunsch!', remis: 'Ein ausgeglichenes Ende.' },
};
const GRUND = { matt: 'Schachmatt', patt: 'Patt', '50': '50-Züge-Regel', wiederholung: 'Dreifache Stellungswiederholung',
  material: 'Ungenügendes Material', aufgabe: 'Aufgabe', remis: 'Remis vereinbart' };

// ---------- Speicherstand ----------
let daten = { elo: 800, stats: {}, partien: [], ton: true, aktuell: null, wahl: { bot: 800, farbe: 'w' } };
try { Object.assign(daten, JSON.parse(localStorage.getItem(SPEICHER) || '{}')); } catch {}
for (const k of Object.keys(BOTS)) daten.stats[k] = daten.stats[k] || { s: 0, r: 0, n: 0 };
const speichern = () => { try { localStorage.setItem(SPEICHER, JSON.stringify(daten)); } catch {} };

// ---------- Spielzustand ----------
let st = new Stellung();
let partie = null;          // { bot, farbe (1|-1), zuege: [{uci, san}], start, startFen }
let ansichtSchwarz = false; // Brett von Schwarz aus gesehen
let auswahl = -1, ziele = [], tipp = null, vorbei = null, botDenkt = false, anfrage = 0;

// ---------- Engine (Web Worker, sonst Hauptthread) ----------
let worker = null, workerBereit = false, ohneWorker = false;
const offen = new Map();
let naechsteId = 1;
function engineStarten() {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => {
      const n = e.data;
      if (n.bereit) { workerBereit = true; return; }
      const p = offen.get(n.id); if (!p) return;
      offen.delete(n.id);
      n.ok ? p.ok(n.ergebnis) : p.fehler(new Error(n.fehler));
    };
    worker.onerror = e => { e.preventDefault?.(); aufHauptthread(); };
    setTimeout(() => { if (!workerBereit) aufHauptthread(); }, 4000);
  } catch { aufHauptthread(); }
}
function aufHauptthread() {
  if (ohneWorker) return;
  ohneWorker = true;
  try { worker && worker.terminate(); } catch {}
  worker = null;
  const warte = [...offen.values()]; offen.clear();
  for (const p of warte) lokalRechnen(p.n).then(p.ok, p.fehler);
}
let engineModul = null;
async function lokalRechnen(n) {
  engineModul = engineModul || await import('./engine.js');
  await new Promise(r => setTimeout(r, 30));   // erst neu zeichnen lassen
  return engineModul.bearbeite(n);
}
function frageEngine(n) {
  n = { ...n, id: naechsteId++, fen: partie.startFen, zuege: partie.zuege.map(z => z.uci) };
  if (ohneWorker || !worker) return lokalRechnen(n);
  return new Promise((ok, fehler) => { offen.set(n.id, { ok, fehler, n }); worker.postMessage(n); });
}

// ---------- Ton & Vibration ----------
let audio = null;
function ton(art) {
  if (!daten.ton) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    const klick = (f, dauer, laut, start = 0) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t + start); o.frequency.exponentialRampToValueAtTime(f * .55, t + start + dauer);
      g.gain.setValueAtTime(0, t + start); g.gain.linearRampToValueAtTime(laut, t + start + .004);
      g.gain.exponentialRampToValueAtTime(.0001, t + start + dauer);
      o.connect(g).connect(audio.destination); o.start(t + start); o.stop(t + start + dauer + .02);
    };
    if (art === 'zug') klick(420, .07, .09);
    else if (art === 'schlag') { klick(300, .09, .12); klick(520, .06, .06, .03); }
    else if (art === 'schach') { klick(660, .12, .07); klick(880, .14, .05, .07); }
    else if (art === 'ende') { klick(520, .2, .06); klick(390, .3, .06, .16); }
  } catch {}
}
const vibrieren = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

// ---------- Hilfen ----------
const deutsch = san => san.replace(/[NBRQK]/g, c => ({ N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' })[c]);
const spielerAmZug = () => partie && !vorbei && !botDenkt && st.amZug === partie.farbe;
function meldung(text) { $('meldung').textContent = text || ''; }

function feldAusPunkt(x, y) {
  const r = $('brett').getBoundingClientRect();
  const c = Math.floor((x - r.left) / r.width * 8), z = Math.floor((y - r.top) / r.height * 8);
  if (c < 0 || c > 7 || z < 0 || z > 7) return -1;
  return ansichtSchwarz ? z * 16 + (7 - c) : (7 - z) * 16 + c;
}
function anzeigePos(sq) {   // Spalte/Zeile auf dem Bildschirm
  const f = sq & 7, r = sq >> 4;
  return ansichtSchwarz ? { c: 7 - f, z: r } : { c: f, z: 7 - r };
}

// ---------- Brett zeichnen ----------
const brett = $('brett');
const felder = [];
for (let i = 0; i < 64; i++) { const d = document.createElement('div'); brett.appendChild(d); felder.push(d); }

function zeichnen() {
  const letzt = st.letzterZug();
  const schachFeld = st.imSchach() ? st.koenig[st.amZug] : -1;
  for (let i = 0; i < 64; i++) {
    const z = i >> 3, c = i & 7;
    const sq = ansichtSchwarz ? z * 16 + (7 - c) : (7 - z) * 16 + c;
    const p = st.brett[sq];
    let k = 'feld' + ((((sq >> 4) + (sq & 7)) & 1) ? '' : ' d');
    if (letzt && (zugVon(letzt) === sq || zugNach(letzt) === sq)) k += ' letzt';
    if (sq === auswahl) k += ' wahl';
    if (sq === schachFeld) k += ' schach';
    if (tipp && (tipp.von === sq || tipp.nach === sq)) k += ' tipp';
    if (zieh && zieh.aktiv && zieh.sq === sq) k += ' gehoben';
    let html = p ? figurSvg(Math.abs(p), p > 0 ? 1 : -1) : '';
    if (ziele.includes(sq)) html += p ? '<i class="ring"></i>' : '<i class="punkt"></i>';
    if (c === 0) html += `<span class="koord r">${(sq >> 4) + 1}</span>`;
    if (z === 7) html += `<span class="koord l">${'abcdefgh'[sq & 7]}</span>`;
    const d = felder[i];
    if (d.className !== k) d.className = k;
    if (d._html !== html) { d.innerHTML = html; d._html = html; }
  }
  pfeilZeichnen();
  if (b3d && daten.brett3d) b3d.update({ brett: st.brett, auswahl, ziele, schachFeld, tipp, ansichtSchwarz,
    letzt: letzt ? [zugVon(letzt), zugNach(letzt)] : null });
}

// ---------- 3D-Brett (Test) ----------
let b3d = null, b3dLaedt = false;
async function brett3dSetzen(an) {
  daten.brett3d = an; speichern();
  $('rahmen').classList.toggle('drei', an);
  $('d3Btn').classList.toggle('an', an);
  if (an && !b3d && !b3dLaedt) {
    b3dLaedt = true; $('lade3d').classList.remove('versteckt');
    try {
      const m = await import('./brett3d.js');
      b3d = await m.erstelle($('brett3d'), { onFeld: tippeFeld });
    } catch (e) {
      console.error(e);
      daten.brett3d = false; speichern(); $('rahmen').classList.remove('drei'); $('d3Btn').classList.remove('an');
      meldung('3D-Brett konnte nicht geladen werden – zurück zur 2D-Ansicht.');
    } finally { b3dLaedt = false; $('lade3d').classList.add('versteckt'); }
  }
  if (b3d) b3d.setAktiv(daten.brett3d);
  zeichnen();
}

function pfeilZeichnen() {
  const svg = $('pfeil');
  if (!tipp) { svg.innerHTML = ''; return; }
  const a = anzeigePos(tipp.von), b = anzeigePos(tipp.nach);
  const x1 = a.c + .5, y1 = a.z + .5, x2 = b.c + .5, y2 = b.z + .5;
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
  const ex = x2 - ux * .32, ey = y2 - uy * .32;
  const sp = .26, px = -uy * sp, py = ux * sp;
  svg.innerHTML = `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="#5fbf7fcc" stroke-width=".17" stroke-linecap="round"/>
    <polygon points="${x2 - ux * .08},${y2 - uy * .08} ${ex - ux * .12 + px},${ey - uy * .12 + py} ${ex - ux * .12 - px},${ey - uy * .12 - py}" fill="#5fbf7fcc"/>`;
}

function leistenZeichnen() {
  if (!partie) return;
  const bot = BOTS[partie.bot];
  const obenFarbe = ansichtSchwarz ? 1 : -1;
  const info = farbe => farbe === partie.farbe
    ? { av: AVATARE.du, name: `Du <small>${Math.round(daten.elo)}</small>` }
    : { av: AVATARE[bot.avatar], name: `${bot.name} <small>${bot.elo}</small>` };
  const o = info(obenFarbe), u = info(-obenFarbe);
  $('avOben').innerHTML = o.av; $('nameOben').innerHTML = o.name;
  $('avUnten').innerHTML = u.av; $('nameUnten').innerHTML = u.name;
  // geschlagene Figuren und Materialvorsprung
  const anzahl = { 1: [0, 0, 0, 0, 0, 0, 0], '-1': [0, 0, 0, 0, 0, 0, 0] };
  for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = st.brett[sq]; if (p) anzahl[p > 0 ? 1 : -1][Math.abs(p)]++; }
  const START = [0, 8, 2, 2, 2, 1, 1], WERT = [0, 1, 3, 3, 5, 9, 0];
  const mat = f => anzahl[f].reduce((s, n, t) => s + n * WERT[t], 0);
  const beute = farbe => {   // was 'farbe' geschlagen hat
    let html = '';
    for (const t of [DAME, TURM, LAEUFER, SPRINGER, BAUER]) {
      const fehlt = Math.max(0, START[t] - anzahl[-farbe][t]);
      for (let i = 0; i < fehlt; i++) html += figurSvg(t, -farbe, 'mini');
    }
    const d = mat(farbe) - mat(-farbe);
    if (d > 0) html += `<b>+${d}</b>`;
    return html;
  };
  $('beuteOben').innerHTML = beute(obenFarbe); $('beuteUnten').innerHTML = beute(-obenFarbe);
  const botLeiste = obenFarbe === partie.farbe ? 'leisteUnten' : 'leisteOben';
  if ($('denkt').parentElement.id !== botLeiste) $(botLeiste).appendChild($('denkt'));
  $('denkt').classList.toggle('an', botDenkt);
}

function zuglisteZeichnen() {
  const l = $('zugliste');
  if (!partie) { l.innerHTML = ''; return; }
  const startSchwarz = zugFarbe(0) < 0;
  let html = '', nr = 1, i = 0;
  const z = partie.zuege;
  if (startSchwarz && z.length) { html += `<span class="paar"><span class="nr">1.</span><span class="z">…</span><span class="z${z.length === 1 ? ' neu' : ''}">${deutsch(z[0].san)}</span></span>`; i = 1; nr = 2; }
  for (; i < z.length; i += 2, nr++) {
    const a = z[i], b = z[i + 1];
    html += `<span class="paar"><span class="nr">${nr}.</span><span class="z${i === z.length - 1 ? ' neu' : ''}">${deutsch(a.san)}</span>` +
      `<span class="z${i + 1 === z.length - 1 ? ' neu' : ''}">${b ? deutsch(b.san) : ''}</span></span>`;
  }
  l.innerHTML = html;
  l.scrollLeft = l.scrollWidth; l.scrollTop = l.scrollHeight;
}

function knoepfeZeichnen() {
  const laeuft = partie && !vorbei;
  const eigeneZuege = partie ? partie.zuege.filter((_, i) => zugFarbe(i) === partie.farbe).length : 0;
  $('zurueckBtn').disabled = !laeuft || eigeneZuege === 0;
  $('tippBtn').disabled = !spielerAmZug();
  $('remisBtn').disabled = !spielerAmZug() || partie.zuege.length < 2;
  $('aufgebenBtn').disabled = !laeuft;
  $('eloAnzeige').textContent = Math.round(daten.elo);
  $('tonBtn').style.opacity = daten.ton ? 1 : .45;
}
const startFarben = new Map();
function zugFarbe(i) {
  if (!startFarben.has(partie.startFen)) startFarben.set(partie.startFen, new Stellung(partie.startFen).amZug);
  return startFarben.get(partie.startFen) * (i % 2 ? -1 : 1);
}

function allesZeichnen() { zeichnen(); leistenZeichnen(); zuglisteZeichnen(); knoepfeZeichnen(); }

// ---------- Bedienung: Tippen und Ziehen ----------
let zieh = null;   // { sq, x, y, aktiv, warGewaehlt }
const ziehEl = $('zieh');

function waehle(sq) {
  auswahl = sq;
  ziele = st.legaleZuege().filter(m => zugVon(m) === sq).map(zugNach);
}
function abwaehlen() { auswahl = -1; ziele = []; }

// Tippen auf ein Feld (vom 3D-Brett)
function tippeFeld(sq) {
  if (!spielerAmZug()) return;
  if (auswahl >= 0 && ziele.includes(sq)) { versucheZug(auswahl, sq); return; }
  const p = st.brett[sq];
  if (p && Math.sign(p) === partie.farbe && auswahl !== sq) waehle(sq); else abwaehlen();
  zeichnen();
}

brett.addEventListener('pointerdown', e => {
  if (!spielerAmZug()) return;
  if (e.button > 0) return;
  const sq = feldAusPunkt(e.clientX, e.clientY);
  if (sq < 0) return;
  if (auswahl >= 0 && ziele.includes(sq)) { versucheZug(auswahl, sq); return; }
  const p = st.brett[sq];
  if (p && Math.sign(p) === partie.farbe) {
    const warGewaehlt = auswahl === sq;
    waehle(sq);
    zieh = { sq, x: e.clientX, y: e.clientY, aktiv: false, warGewaehlt };
    try { brett.setPointerCapture(e.pointerId); } catch {}
  } else abwaehlen();
  zeichnen();
});
brett.addEventListener('pointermove', e => {
  if (!zieh) return;
  if (!zieh.aktiv && Math.hypot(e.clientX - zieh.x, e.clientY - zieh.y) > 6) {
    zieh.aktiv = true;
    const p = st.brett[zieh.sq], g = $('rahmen').clientWidth / 8 * 1.15;
    ziehEl.innerHTML = figurSvg(Math.abs(p), Math.sign(p));
    ziehEl.style.width = ziehEl.style.height = g + 'px';
    ziehEl.classList.remove('versteckt');
    zeichnen();
  }
  if (zieh.aktiv) {
    ziehEl.style.left = e.clientX + 'px'; ziehEl.style.top = e.clientY + 'px';
    const ueber = feldAusPunkt(e.clientX, e.clientY);
    felder.forEach((d, i) => d.classList.remove('hover'));
    if (ueber >= 0 && ziele.includes(ueber)) {
      const a = anzeigePos(ueber); felder[a.z * 8 + a.c].classList.add('hover');
    }
  }
});
function ziehEnde(e, abbruch) {
  if (!zieh) return;
  const z = zieh; zieh = null;
  ziehEl.classList.add('versteckt');
  felder.forEach(d => d.classList.remove('hover'));
  const sq = abbruch ? -1 : feldAusPunkt(e.clientX, e.clientY);
  if (z.aktiv) {
    if (sq >= 0 && ziele.includes(sq)) { versucheZug(z.sq, sq); return; }
  } else if (z.warGewaehlt && sq === z.sq) abwaehlen();
  zeichnen();
}
brett.addEventListener('pointerup', e => ziehEnde(e, false));
brett.addEventListener('pointercancel', e => ziehEnde(e, true));

function versucheZug(von, nach) {
  const moeglich = st.legaleZuege().filter(m => zugVon(m) === von && zugNach(m) === nach);
  if (!moeglich.length) return;
  if (moeglich.length > 1) { umwandlungWaehlen(moeglich); return; }
  zugAusfuehren(moeglich[0]);
}

function umwandlungWaehlen(moeglich) {
  const box = $('umwWahl');
  box.innerHTML = '';
  for (const t of [DAME, TURM, LAEUFER, SPRINGER]) {
    const b = document.createElement('button');
    b.className = 'btn'; b.title = { 5: 'Dame', 4: 'Turm', 3: 'Läufer', 2: 'Springer' }[t];
    b.innerHTML = figurSvg(t, partie.farbe);
    b.onclick = () => { $('umwSchleier').classList.add('versteckt'); zugAusfuehren(moeglich.find(m => zugUmw(m) === t)); };
    box.appendChild(b);
  }
  $('umwSchleier').classList.remove('versteckt');
}
$('umwAbbruch').onclick = () => { $('umwSchleier').classList.add('versteckt'); abwaehlen(); zeichnen(); };

// ---------- Züge ----------
function zugAusfuehren(m) {
  const san = st.san(m), uci = st.uci(m);
  const schlag = zugFlags(m) & F_SCHLAG;
  st.ziehen(m);
  partie.zuege.push({ uci, san });
  abwaehlen(); tipp = null;
  meldung('');
  if (st.imSchach()) ton('schach'); else ton(schlag ? 'schlag' : 'zug');
  if (schlag) vibrieren(25);
  daten.aktuell = partie; speichern();
  const s = st.status();
  allesZeichnen();
  if (s) { partieEnde(s.ergebnis, s.grund); return; }
  if (st.amZug !== partie.farbe) botZiehen();
}

async function botZiehen() {
  const meine = ++anfrage;
  botDenkt = true; allesZeichnen();
  const beginn = performance.now();
  const bedenkzeit = 400 + Math.random() * 1100;          // künstliche Bedenkzeit 0,4–1,5 s
  let r;
  try { r = await frageEngine({ art: 'zug', stufe: partie.bot }); }
  catch (e) { console.warn(e); r = null; }
  if (meine !== anfrage || !partie || vorbei) return;
  const rest = bedenkzeit - (performance.now() - beginn);
  if (rest > 0) await new Promise(ok => setTimeout(ok, rest));
  if (meine !== anfrage || !partie || vorbei) return;
  botDenkt = false;
  const m = r && st.zugAusUci(r.uci);
  if (!m) { allesZeichnen(); return; }
  zugAusfuehren(m);
}

// ---------- Knöpfe ----------
$('zurueckBtn').onclick = () => {
  if (!partie || vorbei) return;
  anfrage++; botDenkt = false; tipp = null;
  // bis einschließlich zum letzten eigenen Zug zurück
  let n = 0;
  while (partie.zuege.length) {
    const farbe = zugFarbe(partie.zuege.length - 1);
    st.zuruecknehmen(); partie.zuege.pop(); n++;
    if (farbe === partie.farbe) break;
  }
  abwaehlen(); meldung(n ? 'Zug zurückgenommen.' : '');
  daten.aktuell = partie; speichern(); allesZeichnen();
};

$('tippBtn').onclick = async () => {
  if (!spielerAmZug()) return;
  const meine = anfrage;
  meldung('Suche einen guten Zug …');
  $('tippBtn').disabled = true;
  let r = null;
  try { r = await frageEngine({ art: 'tipp' }); } catch (e) { console.warn(e); }
  if (meine !== anfrage || !spielerAmZug() || !r) { knoepfeZeichnen(); return; }
  const m = st.zugAusUci(r.uci);
  if (!m) return;
  tipp = { von: zugVon(m), nach: zugNach(m) };
  meldung('Tipp: ' + deutsch(st.san(m)));
  zeichnen(); knoepfeZeichnen();
};

$('remisBtn').onclick = async () => {
  if (!spielerAmZug()) return;
  const meine = anfrage, bot = BOTS[partie.bot];
  meldung(`${bot.name} überlegt …`);
  let r = null;
  try { r = await frageEngine({ art: 'bewerten' }); } catch (e) { console.warn(e); }
  if (meine !== anfrage || !spielerAmZug() || !r) return;
  const botSicht = -r.wert;                 // Bewertung ist aus Sicht des Spielers (am Zug)
  if (botSicht <= -150) { meldung(''); partieEnde('1/2-1/2', 'remis', bot.remisJa); }
  else meldung(`${bot.name}: „${bot.remisNein}“`);
};

$('aufgebenBtn').onclick = () => {
  if (!partie || vorbei) return;
  frage('Wirklich aufgeben?', () => partieEnde(partie.farbe === 1 ? '0-1' : '1-0', 'aufgabe'));
};
$('drehenBtn').onclick = () => {
  ansichtSchwarz = !ansichtSchwarz;
  if (partie) { partie.gedreht = ansichtSchwarz; daten.aktuell = vorbei ? null : partie; speichern(); }
  allesZeichnen();
};
$('tonBtn').onclick = () => { daten.ton = !daten.ton; speichern(); knoepfeZeichnen(); if (daten.ton) ton('zug'); };
$('neuBtn').onclick = () => startZeigen();
$('d3Btn').onclick = () => brett3dSetzen(!daten.brett3d);

function frage(text, ja) {
  $('frageText').textContent = text;
  $('frageSchleier').classList.remove('versteckt');
  $('frageJa').onclick = () => { $('frageSchleier').classList.add('versteckt'); ja(); };
  $('frageNein').onclick = () => $('frageSchleier').classList.add('versteckt');
}

// ---------- Partie starten / beenden ----------
function partieStarten(botElo, farbWahl) {
  const farbe = farbWahl === 'w' ? 1 : farbWahl === 'b' ? -1 : (Math.random() < .5 ? 1 : -1);
  partie = { bot: botElo, farbe, zuege: [], start: new Date().toISOString(), startFen: START_FEN, gedreht: farbe < 0 };
  st = new Stellung(START_FEN);
  ansichtSchwarz = farbe < 0;
  vorbei = null; tipp = null; botDenkt = false; anfrage++; abwaehlen();
  daten.aktuell = partie; speichern();
  meldung(farbe > 0 ? 'Du spielst Weiß – du beginnst.' : `Du spielst Schwarz – ${BOTS[botElo].name} beginnt.`);
  allesZeichnen();
  if (st.amZug !== farbe) botZiehen();
}

function pgnErzeugen(p, ergebnis, grund) {
  const d = new Date(p.start);
  const datum = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  const bot = BOTS[p.bot], du = `Du (${Math.round(daten.elo)})`;
  const weiss = p.farbe > 0 ? du : bot.name, schwarz = p.farbe > 0 ? bot.name : du;
  const kopf = [['Event', 'Kommandozentrale Schach'], ['Site', 'Kommandozentrale'], ['Date', datum], ['Round', '-'],
    ['White', weiss], ['Black', schwarz], ['Result', ergebnis],
    [p.farbe > 0 ? 'BlackElo' : 'WhiteElo', String(bot.elo)], ['Termination', GRUND[grund] || grund]];
  if (p.startFen && p.startFen !== START_FEN) kopf.push(['SetUp', '1'], ['FEN', p.startFen]);
  let text = kopf.map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n';
  let zeile = '';
  p.zuege.forEach((z, i) => { zeile += (i % 2 === 0 ? `${i / 2 + 1}. ` : '') + z.san + ' '; });
  zeile += ergebnis;
  // Zeilen auf 80 Zeichen umbrechen
  let out = '', l = '';
  for (const w of zeile.split(' ')) { if ((l + ' ' + w).trim().length > 80) { out += l.trim() + '\n'; l = ''; } l += ' ' + w; }
  return text + out + l.trim() + '\n';
}

function partieEnde(ergebnis, grund, botSatz, ohneDialog = false) {
  if (!partie || vorbei) return;
  anfrage++; botDenkt = false; abwaehlen(); tipp = null;
  vorbei = { ergebnis, grund };
  const bot = BOTS[partie.bot];
  const punkte = ergebnis === '1/2-1/2' ? 0.5 : (ergebnis === '1-0') === (partie.farbe === 1) ? 1 : 0;
  // Elo-Formel: Erwartung gegen die Bot-Elo, K = 32
  const pgn = pgnErzeugen(partie, ergebnis, grund);
  const erwartet = 1 / (1 + Math.pow(10, (bot.elo - daten.elo) / 400));
  const alt = daten.elo;
  daten.elo = Math.max(100, daten.elo + 32 * (punkte - erwartet));
  const s = daten.stats[partie.bot];
  if (punkte === 1) s.s++; else if (punkte === 0) s.n++; else s.r++;
  daten.partien.unshift({ datum: partie.start, bot: partie.bot, farbe: partie.farbe, ergebnis, grund, punkte, zuege: partie.zuege.length, pgn });
  daten.partien = daten.partien.slice(0, 20);
  daten.aktuell = null;
  speichern();
  ton('ende');
  meldung('Partie beendet – „Neu“ startet eine weitere.');
  allesZeichnen();
  const diff = Math.round(daten.elo) - Math.round(alt);
  $('endeTitel').textContent = punkte === 1 ? 'SIEG' : punkte === 0 ? 'NIEDERLAGE' : 'REMIS';
  $('endeErgebnis').textContent = ergebnis.replace('1/2-1/2', '½–½').replace('-', '–');
  $('endeGrund').textContent = GRUND[grund] || grund;
  $('endeElo').textContent = Math.round(daten.elo);
  const ed = $('endeEloDiff');
  ed.textContent = diff > 0 ? `(+${diff})` : diff < 0 ? `(${diff})` : '(±0)';
  ed.className = 'elo-aenderung ' + (diff > 0 ? 'plus' : diff < 0 ? 'minus' : '');
  $('endeAvatar').innerHTML = AVATARE[bot.avatar];
  $('endeSatz').textContent = botSatz || (punkte === 1 ? bot.niederlage : punkte === 0 ? bot.sieg : bot.remis);
  $('endePgnBtn').onclick = () => pgnZeigen(pgn, 'PGN dieser Partie');
  if (!ohneDialog) setTimeout(() => { if (vorbei) $('endeSchleier').classList.remove('versteckt'); }, grund === 'matt' ? 700 : 250);
}
$('endeBrettBtn').onclick = () => $('endeSchleier').classList.add('versteckt');
$('endeNochmalBtn').onclick = () => { $('endeSchleier').classList.add('versteckt'); partieStarten(partie.bot, partie.farbe > 0 ? 'b' : 'w'); };
$('endeAndererBtn').onclick = () => { $('endeSchleier').classList.add('versteckt'); startZeigen(); };

// ---------- PGN ----------
function pgnZeigen(pgn, titel) {
  $('pgnTitel').textContent = titel; $('pgnText').value = pgn; $('pgnHinweis').textContent = '';
  $('pgnSchleier').classList.remove('versteckt');
}
$('pgnSchliessen').onclick = () => $('pgnSchleier').classList.add('versteckt');
$('pgnKopieren').onclick = async () => {
  const t = $('pgnText');
  let ok = false;
  try { await navigator.clipboard.writeText(t.value); ok = true; } catch {}
  if (!ok) { try { t.focus(); t.select(); ok = document.execCommand('copy'); } catch {} }
  $('pgnHinweis').textContent = ok ? 'Kopiert ✓' : 'Text ist markiert – bitte selbst kopieren.';
  if (!ok) { t.focus(); t.select(); }
};

// ---------- Startkarte ----------
let wahl = { ...daten.wahl };
function startZeigen() {
  const laeuft = partie && !vorbei && partie.zuege.some((_, i) => zugFarbe(i) === partie.farbe);
  $('laufendHinweis').classList.toggle('versteckt', !laeuft);
  $('fortsetzenBtn').classList.toggle('versteckt', !(partie && !vorbei));
  const liste = $('gegnerListe'); liste.innerHTML = '';
  for (const [k, b] of Object.entries(BOTS)) {
    const s = daten.stats[k];
    const el = document.createElement('button');
    el.className = +k === +wahl.bot ? 'an' : '';
    el.innerHTML = `<div class="avatar">${AVATARE[b.avatar]}</div><div><b>${b.name}</b><span class="elo">${b.elo}</span>
      <div class="satz">${b.satz}</div><div class="bilanz">Siege ${s.s} · Remis ${s.r} · Niederlagen ${s.n}</div></div>`;
    el.onclick = () => { wahl.bot = +k; startZeigen(); };
    liste.appendChild(el);
  }
  const fw = $('farbWahl'); fw.innerHTML = '';
  for (const [k, txt, bild] of [['w', 'Weiß', figurSvg(KOENIG, 1)], ['z', 'Zufall', '<span class="zufall">?</span>'], ['b', 'Schwarz', figurSvg(KOENIG, -1)]]) {
    const el = document.createElement('button');
    el.className = 'btn' + (wahl.farbe === k ? ' an' : '');
    el.innerHTML = bild + txt;
    el.onclick = () => { wahl.farbe = k; startZeigen(); };
    fw.appendChild(el);
  }
  const pl = $('partienListe'); pl.innerHTML = '';
  if (!daten.partien.length) pl.innerHTML = '<p style="font-size:12px;margin:0">Noch keine Partien gespielt.</p>';
  for (const p of daten.partien) {
    const el = document.createElement('button');
    const d = new Date(p.datum);
    const art = p.punkte === 1 ? ['s', 'Sieg'] : p.punkte === 0 ? ['n', 'Niederlage'] : ['r', 'Remis'];
    el.innerHTML = `<span><span class="${art[0]}">${art[1]}</span> gegen ${BOTS[p.bot]?.name || p.bot} (${p.farbe > 0 ? 'Weiß' : 'Schwarz'})</span>` +
      `<span style="color:var(--dim)">${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })} · ${Math.ceil(p.zuege / 2)} Z.</span>`;
    el.onclick = () => pgnZeigen(p.pgn, `${art[1]} gegen ${BOTS[p.bot]?.name || p.bot}`);
    pl.appendChild(el);
  }
  $('startSchleier').classList.remove('versteckt');
}
$('fortsetzenBtn').onclick = () => $('startSchleier').classList.add('versteckt');
$('startBtn').onclick = () => {
  daten.wahl = { ...wahl };
  const laeuft = partie && !vorbei && partie.zuege.some((_, i) => zugFarbe(i) === partie.farbe);
  $('startSchleier').classList.add('versteckt');
  if (laeuft) partieEnde(partie.farbe === 1 ? '0-1' : '1-0', 'aufgabe', null, true);
  partieStarten(wahl.bot, wahl.farbe);
};

// ---------- Start ----------
engineStarten();
if (daten.aktuell && BOTS[daten.aktuell.bot]) {
  try {
    partie = daten.aktuell;
    partie.startFen = partie.startFen || START_FEN;
    st = stellungAus(partie.startFen, partie.zuege.map(z => z.uci));
    ansichtSchwarz = partie.gedreht ?? partie.farbe < 0;
    meldung('Partie fortgesetzt.');
    allesZeichnen();
    const s = st.status();
    if (s) partieEnde(s.ergebnis, s.grund);
    else if (st.amZug !== partie.farbe) botZiehen();
  } catch (e) {
    console.warn('Spielstand unlesbar', e);
    partie = null; daten.aktuell = null; speichern();
  }
}
if (!partie) {
  st = new Stellung(); allesZeichnen(); startZeigen();
}

if (daten.brett3d) brett3dSetzen(true);

// für Tests
window.__schach = { get st() { return st; }, get partie() { return partie; }, get daten() { return daten; },
  get botDenkt() { return botDenkt; }, get b3d() { return b3d; }, get ohneWorker() { return ohneWorker; }, feldName };
