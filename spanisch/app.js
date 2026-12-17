// Spanisch lernen – App-Logik (Startseite, Kurs, Lektionen, Übungen, Wiederholung, Nachschlagen, Einstellungen).
// Speicher: online über claude.use("db"), Sammlung "spanisch" mit den Dokumenten
//   "fortschritt" (Lektionen, Serie, Tageszeiten, Einstellungen, Statistik, Erfolge) und
//   "karten" ({ karten: { id: [stufe, fälligAmTag, wiederholungen, fehler] } }),
// sonst (oder bis der Online-Speicher antwortet) localStorage "spanisch-v1". Gespeichert wird gebündelt (debounce).

import { EINHEITEN, LEKTIONEN, KARTEN, GENUS, PHRASEN_EXTRA, AUSSPRACHE, VERSION, norm, lektion, einheitVon, kartenVon } from './kurs.js';
import { autoModul } from './auto.js';

let AUTO = null; // Auto-Modus (auto.js), wird in aufbauen() angelegt

// ---------- Helfer ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) add(el, kid instanceof Node ? kid : String(kid));
  return el;
}
const add = (el, ...k) => el.append(...k.flat(Infinity).filter(x => x != null && x !== false).map(x => x instanceof Node ? x : String(x)));
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const pad = (n) => String(n).padStart(2, '0');

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  slow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15c0-4 3.5-7 8-7s7 3 7 6h2.2c.5 0 .8.5.5.9L19 17H5.5A2.5 2.5 0 0 1 3 15z" fill="currentColor"/><circle cx="7.5" cy="18.5" r="1.3" fill="currentColor"/><circle cx="15" cy="18.5" r="1.3" fill="currentColor"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 5.5 5 10.5A5 5 0 0 1 7 13c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z" fill="currentColor"/></svg>',
  snow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill="currentColor"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5c0-.8-.7-1.5-1.5-1.5H13v16h5.5c.8 0 1.5-.7 1.5-1.5z" fill="currentColor"/></svg>',
  map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="2"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const icon = (n, cls = 'ic') => h('span', { class: cls, html: ICON[n] });

// ---------- Datum ----------
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const heute = () => ymd(new Date());
const tagNr = (s) => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const heuteNr = () => tagNr(heute());
const nrZuYmd = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
function wocheVon(nr) {
  const tag = (new Date(nr * 864e5).getUTCDay() + 6) % 7;
  const donnerstag = nr - tag + 3;
  const jahr = new Date(donnerstag * 864e5).getUTCFullYear();
  return `${jahr}-W${pad(Math.floor((donnerstag - tagNr(jahr + '-01-01')) / 7) + 1)}`;
}

// ---------- Zustand ----------
const LS_KEY = 'spanisch-v1';
const COL = 'spanisch';
const INTERVALL = [0, 1, 2, 4, 7, 14, 30]; // Tage je Stufe (Leitner)
const MAX_STUFE = 6;
const neu = () => ({
  v: 1, lektionen: {}, tage: {},
  serie: { n: 0, best: 0, letzter: null, freezeWoche: null, freezeTage: [] },
  einst: { ziel: 10, ton: true, la: true, stimme: '' },
  stats: { richtig: 0, falsch: 0, sprechen: 0, runden: 0, wiederholt: 0 },
  erfolge: {}, karten: {},
});
function vervollstaendigen(o) {
  const d = neu();
  if (!isObj(o)) return d;
  o = clone(o);
  return {
    ...d, ...o,
    lektionen: isObj(o.lektionen) ? o.lektionen : {}, tage: isObj(o.tage) ? o.tage : {},
    serie: { ...d.serie, ...(isObj(o.serie) ? o.serie : {}) }, einst: { ...d.einst, ...(isObj(o.einst) ? o.einst : {}) },
    stats: { ...d.stats, ...(isObj(o.stats) ? o.stats : {}) }, erfolge: isObj(o.erfolge) ? o.erfolge : {},
    karten: isObj(o.karten) ? o.karten : {},
  };
}
let P = neu();
const leer = (p) => !Object.keys(p.lektionen).length && !Object.keys(p.karten).length && !Object.keys(p.tage).length;

// zwei Stände zusammenführen (z. B. Gerät war offline und hat schon gelernt)
function zusammen(a, b) {
  if (!b || leer(b)) return a;
  if (!a || leer(a)) return b;
  const r = clone(a);
  for (const [id, x] of Object.entries(b.lektionen)) if (!r.lektionen[id] || (x.best || 0) > (r.lektionen[id].best || 0)) r.lektionen[id] = x;
  for (const [t, s] of Object.entries(b.tage)) r.tage[t] = Math.max(r.tage[t] || 0, s);
  for (const [id, k] of Object.entries(b.karten)) { const m = r.karten[id]; if (!m || (k[2] || 0) > (m[2] || 0)) r.karten[id] = k; }
  for (const k of Object.keys(r.stats)) r.stats[k] = Math.max(r.stats[k] || 0, b.stats[k] || 0);
  r.erfolge = { ...b.erfolge, ...r.erfolge };
  if ((b.serie.letzter || '') > (r.serie.letzter || '')) r.serie = { ...b.serie, best: Math.max(b.serie.best || 0, r.serie.best || 0) };
  return r;
}

// ---------- Speicher ----------
const sp = { art: 'lokal', col: null, zuletzt: {}, timer: 0, erster: 0, offen: false };
const lesLokal = () => { try { const o = JSON.parse(localStorage.getItem(LS_KEY)); return isObj(o) ? vervollstaendigen(o) : null; } catch { return null; } };
function speichern() {
  sp.offen = true;
  const jetzt = Date.now();
  if (!sp.erster) sp.erster = jetzt;
  clearTimeout(sp.timer);
  sp.timer = setTimeout(flush, jetzt - sp.erster > 8000 ? 0 : 1500);
}
function flush() {
  clearTimeout(sp.timer); sp.timer = 0; sp.erster = 0;
  if (!sp.offen) return;
  sp.offen = false;
  const grenze = heuteNr() - 120;
  for (const t of Object.keys(P.tage)) if (tagNr(t) < grenze) delete P.tage[t];
  try { localStorage.setItem(LS_KEY, JSON.stringify(P)); } catch { /* voll */ }
  if (sp.art === 'online' && sp.col) {
    const { karten, ...rest } = P;
    const a = JSON.stringify(rest), b = JSON.stringify({ karten });
    if (a !== sp.zuletzt.fortschritt) { sp.zuletzt.fortschritt = a; schreib('fortschritt', rest); }
    if (b !== sp.zuletzt.karten) { sp.zuletzt.karten = b; schreib('karten', { karten }); }
  }
}
async function schreib(id, data, nochmal = true) {
  try { await sp.col.doc(id).set(clone(data)); }
  catch (e) {
    if (nochmal && e?.code === 'unavailable') { setTimeout(() => schreib(id, data, false), 900); return; }
    console.warn('spanisch: speichern fehlgeschlagen', e?.code);
    toast(e?.code === 'quota_exceeded' ? 'Online-Speicher ist voll.' : 'Online speichern hat nicht geklappt – auf diesem Gerät ist alles gesichert.');
    sp.zuletzt[id] = null;
  }
}
addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
addEventListener('pagehide', flush);

const use = (name) => (window.claude?.use ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));
const mitZeitlimit = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('__zeit'), ms))]);

function setWo(art) {
  sp.anzeige = art;
  const el = $('#wo');
  if (!el) return;
  el.dataset.art = art;
  el.title = art === 'online' ? 'Fortschritt online gespeichert – auf allen Geräten gleich' : art === 'verbinde' ? 'Verbinde mit dem Online-Speicher …' : 'Fortschritt nur auf diesem Gerät gespeichert';
}

async function initSpeicher() {
  const lokal = lesLokal();
  if (lokal) P = lokal;
  if (!window.claude?.use) { setWo('lokal'); return; }
  setWo('verbinde');
  const dbP = use('db');
  const db = await mitZeitlimit(dbP, 8000);
  if (db === '__zeit') {
    setWo('lokal');
    dbP.then(spaet => { if (spaet) startOnline(spaet); });
    return;
  }
  if (!db) { setWo('lokal'); return; }
  startOnline(db);
}
function startOnline(db) {
  let col;
  try { col = db.collection(COL); } catch (e) { console.warn('spanisch: db.collection', e); setWo('lokal'); return; }
  sp.col = col;
  let geladen = false;
  const warte = setTimeout(() => { if (!geladen) { setWo('lokal'); toast('Online-Speicher antwortet nicht – dein Fortschritt wird vorerst auf diesem Gerät gesichert.'); } }, 10000);
  col.onSnapshot((snap) => {
    const docs = {};
    // Kopie: Die Daten aus dem Online-Speicher sind schreibgeschützt (eingefroren) – P muss änderbar sein.
    for (const d of snap.docs) docs[d.id] = clone(d.data());
    const remote = docs.fortschritt ? vervollstaendigen({ ...docs.fortschritt, karten: docs.karten?.karten || {} }) : null;
    if (!geladen) {
      if (snap.metadata?.fromCache) return; // auf die Antwort des Servers warten
      geladen = true; clearTimeout(warte);
      if (Array.isArray(docs.fehler?.liste) && !fehlerLog.length) fehlerLog.push(...docs.fehler.liste.slice(-15));
      sp.art = 'online'; setWo('online');
      sp.zuletzt.fortschritt = docs.fortschritt ? JSON.stringify(docs.fortschritt) : null;
      sp.zuletzt.karten = docs.karten ? JSON.stringify(docs.karten) : null;
      const vorher = JSON.stringify(P);
      P = zusammen(remote, P) || P;
      if (!remote || JSON.stringify(P) !== JSON.stringify(remote)) speichern();
      if (JSON.stringify(P) !== vorher && !S) zeichne();
      return;
    }
    // spätere Änderungen (z. B. von einem anderen Gerät) übernehmen, wenn hier nichts offen ist
    const a = docs.fortschritt ? JSON.stringify(docs.fortschritt) : null, b = docs.karten ? JSON.stringify(docs.karten) : null;
    if (remote && (a !== sp.zuletzt.fortschritt || b !== sp.zuletzt.karten) && !sp.offen && !S && !AUTO?.laeuft()) {
      sp.zuletzt.fortschritt = a; sp.zuletzt.karten = b;
      if (JSON.stringify(remote) !== JSON.stringify(P)) { P = remote; try { localStorage.setItem(LS_KEY, JSON.stringify(P)); } catch { /* voll */ } zeichne(); }
    }
  }, (err) => {
    clearTimeout(warte);
    console.warn('spanisch: onSnapshot', err?.code);
    sp.art = 'lokal'; setWo('lokal');
  });
}

// ---------- Ton & Sprache ----------
let audioCtx = null;
function ton(ok) {
  if (!P.einst.ton) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const noten = ok === 'fertig' ? [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]] : ok ? [[660, 0], [880, 0.09]] : [[233, 0], [185, 0.12]];
    for (const [f, dt] of noten) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = ok ? 'sine' : 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(ok ? 0.16 : 0.12, t + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.24);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + dt); o.stop(t + dt + 0.26);
    }
  } catch { /* kein Ton */ }
}

const TTS = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let stimmen = [];
let stimmenGeladen = false;
function ladeStimmen() {
  if (!TTS) return;
  stimmen = speechSynthesis.getVoices().filter(v => /^es([-_]|$)/i.test(v.lang));
  stimmenGeladen = stimmenGeladen || speechSynthesis.getVoices().length > 0;
}
if (TTS) { ladeStimmen(); speechSynthesis.addEventListener?.('voiceschanged', () => { ladeStimmen(); if ((ansicht === 'mehr' || ansicht === 'auto') && !S) zeichne(); }); }
const stimme = () => stimmen.find(v => v.name === P.einst.stimme) || stimmen.find(v => /es[-_]ES/i.test(v.lang)) || stimmen[0] || null;
const hatStimme = () => TTS && stimmen.length > 0;
let stimmeGewarnt = false;
function sprich(text, langsam = false, fertig) {
  if (!TTS) { if (!stimmeGewarnt) { stimmeGewarnt = true; toast('Vorlesen wird von diesem Browser nicht unterstützt.'); } return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text).replace(/…/g, ', ').replace(/\s*\/\s*/g, ', '));
  const v = stimme();
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'es-ES';
  u.rate = langsam ? 0.62 : 0.92;
  if (fertig) { u.onend = fertig; u.onerror = fertig; }
  speechSynthesis.speak(u);
  if (!v && !stimmeGewarnt && stimmenGeladen) { stimmeGewarnt = true; toast('Keine spanische Stimme gefunden – vorgelesen wird mit der Standardstimme.'); }
}
function audio(text, gross = false) {
  return h('span', { class: 'audio' + (gross ? ' gross' : '') },
    h('button', { class: 'abtn', type: 'button', title: 'Vorlesen', 'aria-label': 'Vorlesen', onclick: (e) => { e.stopPropagation(); sprich(text); } }, icon('play')),
    h('button', { class: 'abtn langsam', type: 'button', title: 'Langsam vorlesen', 'aria-label': 'Langsam vorlesen', onclick: (e) => { e.stopPropagation(); sprich(text, true); } }, icon('slow')));
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let srGesperrt = false;

// ---------- Kleine Oberflächen-Bausteine ----------
function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  $('#toasts').append(t);
  setTimeout(() => t.classList.add('weg'), 3200);
  setTimeout(() => t.remove(), 3700);
}
function frage(text, ja = 'Ja', nein = 'Abbrechen') {
  return new Promise((res) => {
    const zu = (w) => { m.remove(); res(w); };
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'modal-karte' }, h('p', {}, text),
        h('div', { class: 'modal-knoepfe' },
          h('button', { class: 'btn leise', type: 'button', onclick: () => zu(false) }, nein),
          h('button', { class: 'btn haupt', type: 'button', onclick: () => zu(true) }, ja))));
    document.body.append(m);
    m.querySelector('.haupt').focus();
  });
}
function markup(txt) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>');
  const out = []; let liste = null, tab = null;
  const schliessen = () => { if (liste) { out.push('<ul>' + liste.join('') + '</ul>'); liste = null; } if (tab) { out.push('<div class="tabwrap"><table>' + tab.join('') + '</table></div>'); tab = null; } };
  for (const roh of String(txt).split('\n')) {
    const l = roh.trim();
    if (!l) { schliessen(); continue; }
    if (l.startsWith('|')) {
      if (liste) schliessen();
      tab = tab || [];
      tab.push('<tr>' + l.split('|').slice(1, -1).map(c => `<td>${inline(c.trim())}</td>`).join('') + '</tr>');
    } else if (l.startsWith('- ')) {
      if (tab) schliessen();
      liste = liste || [];
      liste.push(`<li>${inline(l.slice(2))}</li>`);
    } else { schliessen(); out.push(`<p>${inline(l)}</p>`); }
  }
  schliessen();
  return out.join('');
}
function konfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = h('div', { class: 'konfetti', 'aria-hidden': 'true' });
  const farben = ['#e2603f', '#f2b33d', '#6b9a52', '#3f86b0', '#d9487a'];
  for (let i = 0; i < 36; i++) {
    add(box, h('i', { style: `left:${Math.random() * 100}%;background:${farben[i % farben.length]};animation-delay:${Math.random() * 0.4}s;animation-duration:${1.6 + Math.random()}s;transform:rotate(${Math.random() * 360}deg)` }));
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3200);
}

// ---------- Fortschritt, Serie, Erfolge ----------
const erledigt = (id) => !!P.lektionen[id];
const anzahlErledigt = () => LEKTIONEN.filter(l => erledigt(l.id)).length;
const naechsteLektion = () => LEKTIONEN.find(l => !erledigt(l.id)) || null;
const sekundenHeute = () => P.tage[heute()] || 0;
const minutenHeute = () => Math.floor(sekundenHeute() / 60);
const faellige = () => { const t = heuteNr(); return Object.entries(P.karten).filter(([id, k]) => KARTEN.has(id) && k[1] <= t).sort((a, b) => a[1][1] - b[1][1] || a[1][0] - b[1][0]).map(([id]) => id); };
const gelernteKarten = () => Object.keys(P.karten).filter(id => KARTEN.has(id));

const freezeFrei = (nr) => P.serie.freezeWoche !== wocheVon(nr);
function serieAktuell() {
  const s = P.serie;
  if (!s.letzter) return 0;
  const diff = heuteNr() - tagNr(s.letzter);
  if (diff <= 1) return s.n;
  if (diff === 2 && freezeFrei(heuteNr() - 1)) return s.n;
  return 0;
}
function tagGeschafft() {
  const s = P.serie, t = heuteNr();
  if (s.letzter === heute()) return;
  const diff = s.letzter ? t - tagNr(s.letzter) : 99;
  if (diff === 1) s.n += 1;
  else if (diff === 2 && freezeFrei(t - 1)) {
    s.n += 1; s.freezeWoche = wocheVon(t - 1);
    s.freezeTage = [...(s.freezeTage || []), nrZuYmd(t - 1)].slice(-12);
    setTimeout(() => toast('Gestern war Pause – dein Pause-Tag dieser Woche hält die Serie am Leben.'), 900);
  } else s.n = 1;
  s.letzter = heute();
  s.best = Math.max(s.best || 0, s.n);
}

const ERFOLGE = [
  { id: 'start', titel: 'Erster Schritt', text: 'Die erste Lektion geschafft', ok: () => anzahlErledigt() >= 1 },
  { id: 'stimme', titel: 'Erste Worte', text: 'Die erste Sprechübung gemacht', ok: () => P.stats.sprechen >= 1 },
  { id: 'fuenf', titel: 'In Fahrt', text: '5 Lektionen geschafft', ok: () => anzahlErledigt() >= 5 },
  { id: 'einheit', titel: 'Einheit komplett', text: 'Eine ganze Einheit abgeschlossen', ok: () => EINHEITEN.some(e => e.lektionen.every(l => erledigt(l.id))) },
  { id: 'perfekt', titel: 'Fehlerfrei', text: 'Eine Lektion ganz ohne Fehler', ok: () => false },
  { id: 'wdh', titel: 'Dranbleiben', text: 'Die erste Wiederholung abgeschlossen', ok: () => P.stats.wiederholt >= 1 },
  { id: 'schnell', titel: 'Kurz und gut', text: 'Die erste 5-Minuten-Runde', ok: () => P.stats.runden >= 1 },
  { id: 'ziel', titel: 'Ziel erreicht', text: 'Das Tagesziel zum ersten Mal geschafft', ok: () => false },
  { id: 'serie3', titel: 'Drei am Stück', text: '3 Tage in Folge gelernt', ok: () => P.serie.best >= 3 },
  { id: 'serie7', titel: 'Eine Woche', text: '7 Tage in Folge gelernt', ok: () => P.serie.best >= 7 },
  { id: 'serie30', titel: 'Ein ganzer Monat', text: '30 Tage in Folge gelernt', ok: () => P.serie.best >= 30 },
  { id: 'karten50', titel: 'Wortschatz', text: '50 Wörter und Sätze gesammelt', ok: () => gelernteKarten().length >= 50 },
  { id: 'karten200', titel: 'Schatzkiste', text: '200 Wörter und Sätze gesammelt', ok: () => gelernteKarten().length >= 200 },
  { id: 'richtig100', titel: 'Hundert', text: '100 richtige Antworten', ok: () => P.stats.richtig >= 100 },
  { id: 'richtig500', titel: 'Fünfhundert', text: '500 richtige Antworten', ok: () => P.stats.richtig >= 500 },
  { id: 'fest', titel: 'Fest verankert', text: '25 Karten in der höchsten Stufe', ok: () => Object.values(P.karten).filter(k => k[0] >= 5).length >= 25 },
  { id: 'halb', titel: 'Halbzeit', text: 'Die Hälfte des Kurses geschafft', ok: () => anzahlErledigt() >= Math.ceil(LEKTIONEN.length / 2) },
  { id: 'a1', titel: '¡Enhorabuena!', text: 'Den ganzen Kurs abgeschlossen', ok: () => anzahlErledigt() >= LEKTIONEN.length },
];
function erfolg(id) {
  if (P.erfolge[id]) return;
  P.erfolge[id] = heute();
  const e = ERFOLGE.find(x => x.id === id);
  if (e) setTimeout(() => toast(`Erfolg: ${e.titel} – ${e.text}`), 600);
}
function pruefeErfolge() { for (const e of ERFOLGE) if (!P.erfolge[e.id] && e.ok()) erfolg(e.id); }

// Lernzeit: zählt nur während einer Sitzung, sichtbar und mit Aktivität in der letzten Minute (Auto-Modus: solange er läuft)
let letzteAktivitaet = 0;
const aktiv = () => { letzteAktivitaet = Date.now(); };
addEventListener('pointerdown', aktiv, true);
addEventListener('keydown', aktiv, true);
setInterval(() => {
  const imAuto = AUTO?.zaehlt();
  if (!imAuto && (!S || document.hidden || Date.now() - letzteAktivitaet > 60000)) return;
  const vorher = minutenHeute();
  P.tage[heute()] = sekundenHeute() + 1;
  const ziel = P.einst.ziel;
  if (vorher < ziel && minutenHeute() >= ziel) {
    toast(`Tagesziel geschafft: ${ziel} Minuten! ¡Muy bien!`);
    ton('fertig');
    erfolg('ziel');
    tagGeschafft();
    speichern();
  }
  const z = $('#s-zeit');
  if (z && S?.ende) { const rest = Math.max(0, Math.ceil((S.ende - Date.now()) / 1000)); z.textContent = `${Math.floor(rest / 60)}:${pad(rest % 60)}`; }
}, 1000);

// ---------- Antworten prüfen ----------
const ohnePunkt = (s) => String(s || '').toLowerCase().replace(/[¿?¡!.,;:«»„“"()…–—-]/g, ' ').replace(/\s+/g, ' ').trim();
const PRONOMEN = ['yo', 'ella', 'usted', 'nosotros', 'nosotras', 'vosotros', 'vosotras', 'ellos', 'ellas', 'ustedes'];
const ohnePronomen = (s) => { const w = s.split(' '); return PRONOMEN.includes(w[0]) ? w.slice(1).join(' ') : s; };
function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function akzentHinweis(eingabe, loesung) {
  const a = ohnePunkt(eingabe).split(' '), b = ohnePunkt(loesung).split(' ');
  const falsch = b.filter(w => w !== norm(w) || /ñ/.test(w)).filter(w => !a.includes(w));
  return falsch.length ? `Achte auf die Akzente: ${falsch.map(w => `„${w}“`).join(', ')}.` : 'Achte auf die Akzente.';
}
function genusErklaerung(eingabe, loesung) {
  const ART = { el: 'm', los: 'm', un: 'm', unos: 'm', la: 'f', las: 'f', una: 'f', unas: 'f' };
  const a = norm(eingabe).split(' '), b = norm(loesung).split(' ');
  for (let i = 0; i < b.length - 1; i++) {
    if (!ART[b[i]]) continue;
    const nomen = b[i + 1];
    const j = a.indexOf(nomen);
    if (j > 0 && ART[a[j - 1]] && a[j - 1] !== b[i] && ART[a[j - 1]] !== ART[b[i]]) {
      const g = GENUS.get(nomen) || ART[b[i]];
      const orig = ohnePunkt(loesung).split(' ');
      return `${orig[i]} ${orig[i + 1]} – „${orig[i + 1]}“ ist ${g === 'f' ? 'weiblich' : 'männlich'}.`;
    }
  }
  return '';
}
function vergleiche(eingabe, loesungen) {
  const e = ohnePunkt(eingabe);
  if (!e) return { ok: false };
  for (const l of loesungen) if (e === ohnePunkt(l)) return { ok: true, l };
  let tipp = '';
  if (/\?/.test(eingabe) && !/¿/.test(eingabe) && /¿/.test(loesungen[0])) tipp = ' Tipp: Spanische Fragen beginnen mit ¿.';
  for (const l of loesungen) if (norm(e) === norm(l)) return { ok: true, l, hinweis: akzentHinweis(eingabe, l) + tipp };
  for (const l of loesungen) if (ohnePronomen(norm(e)) === ohnePronomen(norm(l))) return { ok: true, l, hinweis: 'Richtig! Das Pronomen (yo, ella …) kann man im Spanischen meistens weglassen – oder dazusagen.' };
  for (const l of loesungen) {
    const n = norm(l), d = lev(norm(e), n);
    if (d > 0 && d <= (n.length > 14 ? 2 : n.length > 6 ? 1 : 0)) return { ok: true, l, hinweis: `Fast perfekt – kleiner Tippfehler. Genau: „${l}“.` };
  }
  return { ok: false, l: loesungen[0], erklaerung: genusErklaerung(eingabe, loesungen[0]) };
}
function aehnlichkeit(gehoert, ziel) {
  const a = norm(gehoert).split(' '), b = norm(ziel).split(' ').filter(Boolean);
  let treffer = 0; const rest = [...a];
  for (const w of b) { const i = rest.findIndex(x => x === w || (w.length > 4 && lev(x, w) <= 1)); if (i >= 0) { treffer++; rest.splice(i, 1); } }
  return b.length ? treffer / b.length : 0;
}

// ---------- Sitzung (Lektion, Wiederholung, Schnellrunde) ----------
let S = null;
let ansicht = 'heute';

function lektionsSchritte(lek) {
  const ex = lek.uebungen.filter(u => u.typ !== 'zuordnen' && u.typ !== 'hoeren').map(u => ({ ...u }));
  const z = lek.uebungen.find(u => u.typ === 'zuordnen') || { typ: 'zuordnen', paare: pick(lek.woerter, Math.min(5, lek.woerter.length)) };
  const sprechSaetze = new Set(lek.uebungen.filter(u => u.typ === 'sprechen').map(u => norm(u.es)));
  const hoeren = lek.uebungen.filter(u => u.typ === 'hoeren');
  if (!hoeren.length) {
    const kand = lek.saetze.filter(s => !sprechSaetze.has(norm(s.es)));
    const s = pick(kand.length ? kand : lek.saetze, 1)[0];
    if (s) hoeren.push({ typ: 'hoeren', es: s.es, de: s.de });
  }
  if (!ex.some(u => u.typ === 'sprechen') && lek.saetze[0]) ex.push({ typ: 'sprechen', es: lek.saetze[0].es, de: lek.saetze[0].de });
  // Reihenfolge: Zuordnen, zwei Übungen, Hören, Rest (Sprechen zum Schluss)
  const sprechen = ex.filter(u => u.typ === 'sprechen'), rest = ex.filter(u => u.typ !== 'sprechen');
  const folge = [z, ...rest.slice(0, 2), ...hoeren, ...rest.slice(2), ...sprechen];
  return [{ kind: 'intro' }, { kind: 'woerter' }, { kind: 'regel' }, ...folge.map(u => ({ kind: 'ex', ex: u, lek }))];
}

function startLektion(id) {
  const lek = lektion(id);
  if (!lek) return;
  S = { art: 'lektion', lek, schritte: lektionsSchritte(lek), i: 0, richtig: 0, falsch: 0, start: Date.now(), sekStart: sekundenHeute() };
  oeffneSitzung();
}

function kartenModus(id) {
  const k = KARTEN.get(id), st = P.karten[id] || [0];
  const stufe = st[0];
  if (k.art === 'wort') {
    if (stufe <= 1) return 'wahl-es';
    if (stufe === 2) return 'wahl-de';
    return pick(norm(k.es).split(' ').length <= 3 ? ['tippen', 'karte', 'tippen'] : ['karte', 'wahl-de'], 1)[0];
  }
  if (stufe <= 1) return 'wahl-es';
  if (stufe === 2) return 'bauen';
  return pick(['karte', 'bauen', 'karte'], 1)[0];
}
function startWiederholung(freiwillig = false) {
  let ids = faellige();
  if (!ids.length && freiwillig) ids = shuffle(gelernteKarten()).sort((a, b) => P.karten[a][0] - P.karten[b][0]).slice(0, 12);
  if (!ids.length) { toast('Gerade ist nichts zu wiederholen. Mach erst eine Lektion!'); return; }
  ids = shuffle(ids.slice(0, 20));
  S = { art: 'wdh', schritte: ids.map(id => ({ kind: 'karte', id, modus: kartenModus(id) })), i: 0, richtig: 0, falsch: 0, start: Date.now(), sekStart: sekundenHeute(), freiwillig };
  oeffneSitzung();
}
function schnellSchritte() {
  const fertig = LEKTIONEN.filter(l => erledigt(l.id));
  const quelle = fertig.length ? fertig : [LEKTIONEN[0]];
  const ex = shuffle(quelle.flatMap(l => l.uebungen.filter(u => ['luecke', 'bauen', 'uebersetzen', 'hoeren', 'dialog'].includes(u.typ)).map(u => ({ kind: 'ex', ex: { ...u }, lek: l }))));
  const karten = [...faellige(), ...shuffle(gelernteKarten())].filter((v, i, a) => a.indexOf(v) === i)
    .map(id => ({ kind: 'karte', id, modus: kartenModus(id) }));
  if (!karten.length) for (const k of shuffle(kartenVon(quelle[0].id)).slice(0, 8)) karten.push({ kind: 'karte', id: k.id, modus: 'wahl-es', probe: true });
  const out = [];
  while (out.length < 40 && (ex.length || karten.length)) {
    if (karten.length) out.push(karten.shift());
    if (ex.length) out.push(ex.shift());
  }
  return out;
}
function startSchnell() {
  S = { art: 'schnell', schritte: schnellSchritte(), i: 0, richtig: 0, falsch: 0, start: Date.now(), sekStart: sekundenHeute(), ende: Date.now() + 5 * 60 * 1000 };
  oeffneSitzung();
}

function oeffneSitzung() {
  aktiv();
  if (TTS) speechSynthesis.cancel();
  const ov = $('#sitzung');
  ov.hidden = false;
  document.body.classList.add('in-sitzung');
  $('#s-zeit').hidden = S.art !== 'schnell';
  $('#s-titel').textContent = S.art === 'lektion' ? `Einheit ${einheitVon(S.lek).nr} · ${S.lek.titel}` : S.art === 'wdh' ? 'Wiederholung' : '5-Minuten-Runde';
  zeichneSchritt();
}
async function schliesseSitzung(fragen = true) {
  if (fragen && S && !S.fertig && S.i > 2) {
    const ok = await frage(S.art === 'lektion' ? 'Lektion abbrechen? Du kannst sie später jederzeit neu starten.' : 'Runde beenden? Was du schon geübt hast, bleibt gespeichert.', 'Beenden', 'Weiter üben');
    if (!ok) return;
  }
  if (TTS) speechSynthesis.cancel();
  S = null;
  $('#sitzung').hidden = true;
  document.body.classList.remove('in-sitzung');
  speichern();
  zeichne();
}

const fuss = () => $('#s-fuss');
const knopf = () => $('#s-knopf');
function setKnopf(text, an, fn) {
  const b = knopf(); b.textContent = text; b.disabled = !an; b.hidden = false;
  // Sicherheitsnetz: Geht beim Prüfen etwas schief, trotzdem „Weiter“ anbieten (und den Fehler festhalten).
  b.onclick = fn ? (e) => { try { fn(e); } catch (err) { melde(err, 'knopf:' + text); if (fn !== weiter && S) { S.beantwortet = true; setKnopf('Weiter', true, weiter); } } } : null;
}
// Fehler still im Online-Speicher ablegen (Dokument „fehler“), damit sie sich auf dem iPhone nachvollziehen lassen.
const fehlerLog = [], fehlerGesehen = new Set();
function melde(err, wo = '') {
  try {
    const e = { zeit: new Date().toISOString(), wo, msg: String(err?.message || err), stack: String(err?.stack || '').slice(0, 900), ua: navigator.userAgent.slice(0, 160), version: VERSION };
    console.error('spanisch:', wo, err);
    // still protokollieren (kein Hinweis auf dem Bildschirm); gleiche Fehler nur einmal pro Sitzung
    const schluessel = wo + '|' + e.msg + '|' + e.stack.slice(0, 200);
    if (fehlerGesehen.has(schluessel)) return;
    fehlerGesehen.add(schluessel);
    fehlerLog.push(e); if (fehlerLog.length > 15) fehlerLog.shift();
    try { localStorage.setItem('spanisch-fehler', JSON.stringify(fehlerLog)); } catch { /* egal */ }
    if (sp.col) sp.col.doc('fehler').set({ liste: clone(fehlerLog) }).catch(() => {});
  } catch { /* nie selbst abstürzen */ }
}
addEventListener('error', (e) => melde(e.error || e.message, 'global'));
addEventListener('unhandledrejection', (e) => melde(e.reason, 'promise'));
function feedbackLeeren() { const f = $('#s-feedback'); f.className = 'feedback'; f.replaceChildren(); fuss().dataset.zustand = ''; }

function zeichneSchritt() {
  const inhalt = $('#s-inhalt');
  inhalt.replaceChildren();
  inhalt.scrollTop = 0;
  feedbackLeeren();
  S.tasten = [];
  S.zurueck = null;
  S.beantwortet = false;
  const total = S.schritte.length;
  $('#s-balken').style.width = S.art === 'schnell' ? `${Math.min(100, (Date.now() - S.start) / 3000)}%` : `${Math.round(S.i / total * 100)}%`;
  const schritt = S.schritte[S.i];
  const karte = h('div', { class: 'schritt' });
  inhalt.append(karte);
  if (schritt.kind === 'intro') zeigeIntro(karte, S.lek);
  else if (schritt.kind === 'woerter') zeigeWoerter(karte, S.lek);
  else if (schritt.kind === 'regel') zeigeRegel(karte, S.lek);
  else if (schritt.kind === 'ex') zeigeUebung(karte, schritt);
  else if (schritt.kind === 'karte') zeigeKarte(karte, schritt);
}

function weiter() {
  if (!S) return;
  const schritt = S.schritte[S.i];
  if (schritt?.kind === 'ex' && schritt.falsch && !schritt.wieder && S.art === 'lektion' && !['zuordnen', 'sprechen'].includes(schritt.ex.typ)) {
    S.schritte.push({ ...schritt, falsch: false, wieder: true });
  }
  if (schritt?.kind === 'karte' && schritt.falsch && !schritt.wieder) S.schritte.splice(Math.min(S.i + 4, S.schritte.length), 0, { ...schritt, falsch: false, wieder: true, modus: 'karte' });
  S.i += 1;
  const zeitUm = S.art === 'schnell' && Date.now() >= S.ende;
  if (zeitUm && S.art === 'schnell' && S.i < S.schritte.length) { abschluss(); return; }
  if (S.i >= S.schritte.length) {
    if (S.art === 'schnell' && !zeitUm) { S.schritte.push(...schnellSchritte()); }
    else { abschluss(); return; }
  }
  zeichneSchritt();
}

// Ergebnis einer Übung anzeigen
function ergebnis(ok, { loesung = '', de = '', erklaerung = '', hinweis = '', sprechen = '' } = {}) {
  if (!S || S.beantwortet) return;
  S.beantwortet = true;
  try { ergebnisZeigen(ok, { loesung, de, erklaerung, hinweis, sprechen }); }
  catch (err) { melde(err, 'ergebnis'); }
  setKnopf('Weiter', true, weiter);
  try { knopf().focus({ preventScroll: true }); } catch { /* egal */ }
  speichern();
}
function ergebnisZeigen(ok, { loesung, de, erklaerung, hinweis, sprechen }) {
  const schritt = S.schritte[S.i];
  if (!ok) schritt.falsch = true;
  if (!schritt.wieder || ok) { if (ok) { S.richtig++; P.stats.richtig++; } else { S.falsch++; P.stats.falsch++; } }
  ton(ok);
  const f = $('#s-feedback');
  f.className = 'feedback ' + (ok ? 'gut' : 'schlecht');
  fuss().dataset.zustand = ok ? 'gut' : 'schlecht';
  const lob = ['¡Muy bien!', '¡Genial!', '¡Perfecto!', '¡Eso es!', '¡Excelente!', '¡Bien hecho!'];
  f.append(...[
    h('div', { class: 'fb-kopf' }, icon(ok ? 'check' : 'x', 'fb-icon'), h('strong', {}, ok ? pick(lob, 1)[0] : 'Noch nicht ganz')),
    hinweis ? h('p', { class: 'fb-hinweis' }, hinweis) : null,
    !ok && loesung ? h('p', { class: 'fb-loesung' }, h('span', {}, 'Richtig: '), h('b', { lang: 'es' }, loesung), sprechen ? audio(sprechen) : null) : null,
    ok && loesung && sprechen ? h('p', { class: 'fb-loesung' }, h('b', { lang: 'es' }, loesung), audio(sprechen)) : null,
    de ? h('p', { class: 'fb-de' }, de) : null,
    erklaerung ? h('p', { class: 'fb-warum' }, erklaerung) : null,
  ].filter(Boolean));
  if (ok && sprechen && P.einst.ton) setTimeout(() => { try { S && sprich(sprechen); } catch (err) { melde(err, 'sprich'); } }, 350);
}

// ---------- Lektions-Einstieg ----------
function zeigeIntro(el, lek) {
  const e = einheitVon(lek);
  const sprecher = [...new Set(lek.dialog.map(d => d.wer))];
  let alleDe = false;
  const zeilen = lek.dialog.map((d, i) => {
    const de = h('p', { class: 'b-de' }, d.de);
    const blase = h('div', { class: 'blase ' + (sprecher.indexOf(d.wer) % 2 ? 'rechts' : 'links') },
      h('span', { class: 'wer' }, d.wer),
      h('p', { class: 'b-es', lang: 'es' }, d.es),
      de,
      h('div', { class: 'b-knoepfe' }, audio(d.es), h('button', { class: 'mini', type: 'button', onclick: () => blase.classList.toggle('offen') }, 'Übersetzung')));
    blase.style.animationDelay = `${i * 0.08}s`;
    return blase;
  });
  const abspielen = () => {
    let i = 0;
    const naechste = () => { zeilen.forEach(z => z.classList.remove('spricht')); if (i >= lek.dialog.length || !S) return; zeilen[i].classList.add('spricht'); sprich(lek.dialog[i].es, false, () => { i++; setTimeout(naechste, 350); }); };
    naechste();
  };
  add(el, 
    h('p', { class: 'kicker' }, `Einheit ${e.nr} · Lektion ${lek.nr}`),
    h('h2', {}, lek.titel),
    h('p', { class: 'ziel' }, lek.intro),
    h('div', { class: 'dialog-kopf' },
      h('h3', {}, 'Mini-Dialog'),
      h('button', { class: 'chip', type: 'button', onclick: abspielen }, icon('play'), 'Abspielen'),
      h('button', { class: 'chip', type: 'button', onclick: (ev) => { alleDe = !alleDe; zeilen.forEach(z => z.classList.toggle('offen', alleDe)); ev.currentTarget.classList.toggle('an', alleDe); } }, 'Alle übersetzen')),
    h('div', { class: 'dialog' }, zeilen),
    h('p', { class: 'tipp' }, 'Hör dir den Dialog an und lies mit. Tippe auf „Übersetzung“, wenn du etwas nicht verstehst.'),
  );
  setKnopf('Neue Wörter', true, weiter);
}
function zeigeWoerter(el, lek) {
  add(el, 
    h('p', { class: 'kicker' }, 'Neu in dieser Lektion'),
    h('h2', {}, 'Wörter und Wendungen'),
    h('ul', { class: 'wortliste' }, lek.woerter.map(w => h('li', {},
      h('div', {}, h('b', { lang: 'es' }, w.es), h('span', {}, w.de), w.hint && P.einst.la ? h('small', {}, w.hint) : null),
      audio(w.es)))),
  );
  setKnopf('Zur Regel', true, weiter);
}
function zeigeRegel(el, lek) {
  add(el, 
    h('p', { class: 'kicker' }, 'Regel'),
    h('h2', {}, lek.regel.titel),
    h('div', { class: 'regel', html: markup(lek.regel.text) }),
  );
  setKnopf('Los geht’s mit den Übungen', true, weiter);
}

// ---------- Übungen ----------
const TYP_TITEL = { bauen: 'Bau den Satz', luecke: 'Ergänze die Lücke', uebersetzen: 'Übersetze ins Spanische', hoeren: 'Hör zu und wähle', zuordnen: 'Ordne zu', dialog: 'Vervollständige den Dialog', sprechen: 'Sprich nach' };

function optionen(liste, onwahl, cls = 'option') {
  const box = h('div', { class: 'optionen' });
  liste.forEach((text, i) => {
    const b = h('button', { class: cls, type: 'button', 'data-wert': text }, h('span', { class: 'taste' }, String(i + 1)), h('span', { class: 'otext' }, text));
    b.addEventListener('click', () => { if (S.beantwortet) return; box.querySelectorAll('.' + cls).forEach(x => x.classList.toggle('gewaehlt', x === b)); onwahl(text, b); });
    S.tasten.push(b);
    add(box, b);
  });
  return box;
}
function markiere(box, richtig, gewaehlt) {
  box.querySelectorAll('[data-wert]').forEach(b => { b.disabled = true; if (b.dataset.wert === richtig) b.classList.add('richtig'); else if (b.dataset.wert === gewaehlt) b.classList.add('falsch'); });
}

function zeigeUebung(el, schritt) {
  const ex = schritt.ex;
  add(el, h('p', { class: 'kicker' }, TYP_TITEL[ex.typ] + (schritt.wieder ? ' · nochmal' : '')));
  ({ bauen: uBauen, luecke: uLuecke, uebersetzen: uUebersetzen, hoeren: uHoeren, zuordnen: uZuordnen, dialog: uDialog, sprechen: uSprechen })[ex.typ](el, ex, schritt);
}

function bausteine(es) {
  const t = es.split(' ').map(w => w.replace(/[¿?¡!.,;:«»]/g, '')).filter(Boolean);
  if (t[0] && t[0] !== t[0].toLowerCase() && t[0].length > 1 && !/^[A-ZÁÉÍÓÚÑ]+$/.test(t[0])) t[0] = t[0][0].toLowerCase() + t[0].slice(1);
  return t;
}
function uBauen(el, ex) {
  const ziel = bausteine(ex.es);
  let bank = shuffle([...ziel, ...(ex.extra || [])].map((w, i) => ({ w, i })));
  if (bank.map(x => x.w).join(' ') === ziel.join(' ')) bank = bank.reverse();
  const antwort = [];
  const zeile = h('div', { class: 'bau-antwort', 'aria-label': 'Deine Antwort' });
  const vorrat = h('div', { class: 'bau-bank' });
  const neu = () => {
    zeile.replaceChildren(...antwort.map((x, k) => h('button', { class: 'baustein', type: 'button', onclick: () => { if (S.beantwortet) return; antwort.splice(k, 1); neu(); } }, x.w)));
    if (!antwort.length) zeile.append(h('span', { class: 'platzhalter' }, 'Tippe die Wörter in der richtigen Reihenfolge an'));
    S.tasten = [];
    vorrat.replaceChildren(...bank.map((x, k) => {
      const benutzt = antwort.includes(x);
      const b = h('button', { class: 'baustein' + (benutzt ? ' benutzt' : ''), type: 'button', disabled: benutzt || S.beantwortet, onclick: () => { antwort.push(x); neu(); } }, x.w);
      if (!benutzt) S.tasten.push(b);
      return b;
    }));
    setKnopf('Prüfen', antwort.length > 0, pruefen);
  };
  S.zurueck = () => { if (antwort.length && !S.beantwortet) { antwort.pop(); neu(); } };
  const pruefen = () => {
    const satz = antwort.map(x => x.w).join(' ');
    const ok = norm(satz) === norm(ex.es);
    zeile.classList.add(ok ? 'ok' : 'nein');
    vorrat.querySelectorAll('button').forEach(b => { b.disabled = true; });
    ex.nachher?.(ok);
    ergebnis(ok, { loesung: ex.es, sprechen: ex.es, erklaerung: ok ? '' : (genusErklaerung(satz, ex.es) || ex.warum), de: ok ? '' : ex.de, hinweis: ex.hinweis });
  };
  add(el, h('p', { class: 'aufgabe' }, ex.de), zeile, vorrat);
  neu();
}
function uLuecke(el, ex) {
  const [vor, nach] = ex.satz.split(/\[[^\]]+\]/);
  const luecke = h('span', { class: 'luecke' }, ' ');
  let wahl = null;
  const box = optionen(shuffle(ex.optionen), (t) => { wahl = t; luecke.textContent = t; luecke.classList.add('voll'); setKnopf('Prüfen', true, pruefen); });
  const pruefen = () => {
    const ok = wahl === ex.loesung;
    markiere(box, ex.loesung, wahl);
    luecke.textContent = ex.loesung;
    luecke.classList.add(ok ? 'ok' : 'nein');
    ergebnis(ok, { loesung: ex.es, sprechen: ex.es, erklaerung: ex.warum, de: ex.de });
  };
  add(el, h('p', { class: 'satz', lang: 'es' }, vor, luecke, nach), h('p', { class: 'aufgabe klein' }, ex.de), box);
  setKnopf('Prüfen', false, pruefen);
}
// iPhone: Tastatur nach dem Prüfen schließen, damit Ergebnis und „Weiter“ sichtbar sind.
// readOnly statt disabled – so landet ein zweites Enter/„Fertig“ noch bei „Weiter“.
function tastaturZu(inp) { inp.readOnly = true; inp.blur(); }
function eingabeFeld(onEnter) {
  const inp = h('input', { class: 'eingabe', type: 'text', lang: 'es', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Auf Spanisch …', 'aria-label': 'Antwort auf Spanisch' });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onEnter(); } });
  const sonder = h('div', { class: 'sonderzeichen' }, ['á', 'é', 'í', 'ó', 'ú', 'ñ', '¿', '¡'].map(z => h('button', { type: 'button', class: 'sz', tabindex: '-1', onmousedown: (e) => e.preventDefault(), onclick: () => {
    const s = inp.selectionStart ?? inp.value.length, en = inp.selectionEnd ?? s;
    inp.value = inp.value.slice(0, s) + z + inp.value.slice(en); inp.setSelectionRange(s + 1, s + 1); inp.focus(); inp.dispatchEvent(new Event('input'));
  } }, z)));
  return { inp, sonder };
}
function uUebersetzen(el, ex) {
  const { inp, sonder } = eingabeFeld(() => { if (!knopf().disabled) knopf().click(); });
  const pruefen = () => {
    if (S.beantwortet) return;
    const r = vergleiche(inp.value, ex.es);
    tastaturZu(inp);
    inp.classList.add(r.ok ? 'ok' : 'nein');
    ergebnis(r.ok, { loesung: r.ok ? r.l : ex.es[0], sprechen: ex.es[0], hinweis: r.hinweis, erklaerung: r.ok ? '' : (r.erklaerung || ex.warum) });
  };
  inp.addEventListener('input', () => setKnopf('Prüfen', inp.value.trim().length > 0, pruefen));
  add(el, h('p', { class: 'aufgabe' }, ex.de), inp, sonder,
    h('p', { class: 'tipp' }, 'Groß-/Kleinschreibung und Satzzeichen sind egal. Fehlende Akzente zählen als richtig – du bekommst aber einen Hinweis.'));
  setKnopf('Prüfen', false, pruefen);
  setTimeout(() => { if (matchMedia('(pointer: fine)').matches) inp.focus(); }, 60);
}
function deAblenker(es, lek, n = 3) {
  const ok = (x) => x.de && norm(x.es) !== norm(es);
  const eigene = shuffle((lek ? [...lek.saetze, ...lek.dialog] : []).filter(ok).map(x => x.de));
  const fremde = shuffle([...KARTEN.values()].filter(k => k.art === 'satz' && ok(k)).map(x => x.de));
  const ziel = (lek?.saetze.find(x => norm(x.es) === norm(es)) || [...KARTEN.values()].find(x => norm(x.es) === norm(es)))?.de;
  return [...new Set([...eigene.slice(0, 2), ...fremde, ...eigene.slice(2)])].filter(d => d !== ziel).slice(0, n);
}
function hoerbox(es, autoplay = true) {
  const text = h('p', { class: 'hoer-text', lang: 'es', hidden: hatStimme() }, es);
  const box = h('div', { class: 'hoerbox' },
    h('button', { class: 'hoer-gross', type: 'button', 'aria-label': 'Anhören', onclick: () => sprich(es) }, icon('play')),
    h('button', { class: 'hoer-langsam', type: 'button', 'aria-label': 'Langsam anhören', onclick: () => sprich(es, true) }, icon('slow'), 'langsam'),
    text,
    hatStimme() ? h('button', { class: 'mini', type: 'button', onclick: (e) => { text.hidden = false; e.currentTarget.remove(); } }, 'Text zeigen') : h('p', { class: 'tipp' }, 'Keine spanische Stimme gefunden – lies den Satz und wähle die Bedeutung.'));
  if (autoplay) setTimeout(() => { if (S) sprich(es); }, 300);
  return box;
}
function uHoeren(el, ex, schritt) {
  const ablenker = deAblenker(ex.es, schritt.lek).filter(d => d !== ex.de);
  let wahl = null;
  const box = optionen(shuffle([ex.de, ...ablenker]), (t) => { wahl = t; setKnopf('Prüfen', true, pruefen); });
  const pruefen = () => {
    const ok = wahl === ex.de;
    markiere(box, ex.de, wahl);
    el.querySelector('.hoer-text').hidden = false;
    ergebnis(ok, { loesung: ex.es, sprechen: ex.es, de: ok ? '' : ex.de });
  };
  add(el, h('p', { class: 'aufgabe' }, 'Was bedeutet der Satz?'), hoerbox(ex.es), box);
  setKnopf('Prüfen', false, pruefen);
}
function uZuordnen(el, ex) {
  const paare = ex.paare.slice(0, 5);
  let links = null, fehler = 0, fertig = 0;
  const spalteL = h('div', { class: 'spalte' }), spalteR = h('div', { class: 'spalte' });
  const versuch = (bL, bR) => {
    if (bL.dataset.i === bR.dataset.i) {
      [bL, bR].forEach(b => { b.classList.remove('gewaehlt'); b.classList.add('richtig'); b.disabled = true; });
      sprich(paare[+bL.dataset.i].es);
      if (++fertig === paare.length) ergebnis(fehler === 0, { hinweis: fehler ? `Geschafft – mit ${fehler} ${fehler === 1 ? 'Fehlversuch' : 'Fehlversuchen'}. Die Wörter kommen in der Wiederholung wieder.` : 'Alle Paare auf Anhieb richtig.' });
    } else {
      fehler++; ton(false);
      [bL, bR].forEach(b => { b.classList.add('wackeln'); setTimeout(() => b.classList.remove('wackeln', 'gewaehlt'), 450); });
    }
    links = null; rechtsWahl = null;
  };
  let rechtsWahl = null;
  shuffle(paare.map((p, i) => ({ ...p, i }))).forEach(p => spalteL.append(h('button', { class: 'zuord', type: 'button', lang: 'es', 'data-i': p.i, onclick: (e) => {
    const b = e.currentTarget; spalteL.querySelectorAll('.gewaehlt').forEach(x => x.classList.remove('gewaehlt'));
    b.classList.add('gewaehlt'); links = b; if (rechtsWahl) versuch(links, rechtsWahl);
  } }, p.es)));
  shuffle(paare.map((p, i) => ({ ...p, i }))).forEach(p => spalteR.append(h('button', { class: 'zuord', type: 'button', 'data-i': p.i, onclick: (e) => {
    const b = e.currentTarget; spalteR.querySelectorAll('.gewaehlt').forEach(x => x.classList.remove('gewaehlt'));
    b.classList.add('gewaehlt'); rechtsWahl = b; if (links) versuch(links, rechtsWahl);
  } }, p.de)));
  add(el, h('p', { class: 'aufgabe' }, 'Finde die Paare: Spanisch links, Deutsch rechts.'), h('div', { class: 'zuordnen' }, spalteL, spalteR));
  knopf().hidden = true;
}
function uDialog(el, ex, schritt) {
  const lek = schritt.lek;
  const sprecher = [...new Set(lek.dialog.map(d => d.wer))];
  const loesung = lek.dialog[ex.zeile];
  const luecke = h('p', { class: 'b-es', lang: 'es' }, '…');
  const zeilen = lek.dialog.map((d, i) => h('div', { class: 'blase klein ' + (sprecher.indexOf(d.wer) % 2 ? 'rechts' : 'links') + (i === ex.zeile ? ' leer' : '') },
    h('span', { class: 'wer' }, d.wer), i === ex.zeile ? luecke : h('p', { class: 'b-es', lang: 'es' }, d.es)));
  let wahl = null;
  const box = optionen(shuffle(ex.optionen), (t) => { wahl = t; luecke.textContent = t; setKnopf('Prüfen', true, pruefen); });
  const pruefen = () => {
    const ok = wahl === loesung.es;
    markiere(box, loesung.es, wahl);
    luecke.textContent = loesung.es;
    zeilen[ex.zeile].classList.add(ok ? 'ok' : 'nein');
    ergebnis(ok, { loesung: ok ? '' : loesung.es, sprechen: loesung.es, de: loesung.de, erklaerung: ex.warum });
  };
  add(el, h('p', { class: 'aufgabe' }, `Was sagt ${loesung.wer}?`), h('div', { class: 'dialog' }, zeilen), box);
  setKnopf('Prüfen', false, pruefen);
}
function uSprechen(el, ex) {
  const status = h('p', { class: 'sprech-status' }, '');
  const selbst = h('div', { class: 'selbst' },
    h('p', { class: 'tipp' }, SR && !srGesperrt ? 'Kein Mikrofon? Dann lies laut vor und bewerte dich selbst:' : 'Lies den Satz laut vor – am besten zweimal – und bewerte dich selbst:'),
    h('div', { class: 'selbst-knoepfe' },
      h('button', { class: 'btn leise', type: 'button', onclick: () => sprich(ex.es, true) }, 'Nochmal langsam hören'),
      h('button', { class: 'btn gut', type: 'button', onclick: () => fertig(true, 'Super, dass du laut gesprochen hast – genau so bleibt es hängen.') }, 'Laut gesagt')));
  const fertig = (ok, hinweis) => { P.stats.sprechen++; ergebnis(true, { hinweis, loesung: ex.es, sprechen: ok ? '' : ex.es, de: ex.de }); };
  let mic = null;
  if (SR && !srGesperrt) {
    mic = h('button', { class: 'mic', type: 'button', onclick: () => hoere() }, icon('mic'), h('span', {}, 'Antippen und sprechen'));
  }
  let versuche = 0;
  const hoere = () => {
    if (S.beantwortet) return;
    let rec;
    try { rec = new SR(); } catch { srGesperrt = true; mic?.remove(); return; }
    rec.lang = 'es-ES'; rec.interimResults = false; rec.maxAlternatives = 3;
    mic.classList.add('hoert'); status.textContent = 'Ich höre zu …';
    rec.onresult = (e) => {
      const alts = [...e.results[0]].map(a => a.transcript);
      const best = alts.map(a => [a, aehnlichkeit(a, ex.es)]).sort((a, b) => b[1] - a[1])[0];
      versuche++;
      if (best[1] >= 0.7) fertig(true, `Verstanden: „${best[0]}“ – sehr gut ausgesprochen!`);
      else { status.textContent = `Verstanden habe ich: „${best[0]}“. Hör nochmal hin und versuch es erneut${versuche >= 2 ? ' – oder bewerte dich unten selbst' : ''}.`; }
    };
    rec.onerror = (e) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { srGesperrt = true; mic?.remove(); status.textContent = 'Das Mikrofon ist hier nicht verfügbar – sprich einfach laut und bewerte dich selbst.'; }
      else status.textContent = e.error === 'no-speech' ? 'Ich habe nichts gehört. Nochmal?' : 'Das hat nicht geklappt. Nochmal?';
    };
    rec.onend = () => mic?.classList.remove('hoert');
    try { rec.start(); } catch { mic?.classList.remove('hoert'); }
  };
  add(el, 
    h('div', { class: 'sprech-satz' }, h('p', { class: 'satz gross', lang: 'es' }, ex.es), h('p', { class: 'aufgabe klein' }, ex.de), audio(ex.es, true)),
    mic, status, selbst);
  knopf().hidden = true;
  setTimeout(() => { if (S) sprich(ex.es); }, 300);
}

// ---------- Karteikarten (Wiederholung) ----------
function kartenErgebnis(schritt, ok) {
  if (schritt.probe || !P.karten[schritt.id]) return;
  const k = P.karten[schritt.id];
  k[2] = (k[2] || 0) + 1;
  if (ok) {
    if (!schritt.wieder) { k[0] = Math.min(MAX_STUFE, k[0] + 1); k[1] = heuteNr() + INTERVALL[k[0]]; }
  } else { k[0] = 1; k[1] = heuteNr() + 1; k[3] = (k[3] || 0) + 1; }
}
function zeigeKarte(el, schritt) {
  const k = KARTEN.get(schritt.id);
  const hinweis = k.hint && P.einst.la ? k.hint : '';
  const fertig = (ok, extra = {}) => { kartenErgebnis(schritt, ok); ergebnis(ok, { loesung: k.es, sprechen: k.es, de: k.de, hinweis: [extra.hinweis, hinweis].filter(Boolean).join(' '), erklaerung: extra.erklaerung }); };
  const art = k.art === 'wort' ? 'Wort' : 'Satz';
  const stufe = P.karten[schritt.id]?.[0] ?? 0;
  add(el, h('p', { class: 'kicker' }, `${art} · Stufe ${Math.max(1, stufe)} von ${MAX_STUFE}${schritt.wieder ? ' · nochmal' : ''}`));
  const mitSpanisch = KARTEN.size ? [...KARTEN.values()].filter(x => x.art === k.art && x.id !== k.id) : [];
  const ablenkPool = () => { const gelernt = mitSpanisch.filter(x => P.karten[x.id]); return gelernt.length >= 6 ? gelernt : mitSpanisch; };
  if (schritt.modus === 'wahl-es') {
    let wahl = null;
    const opts = shuffle([k.de, ...pick(ablenkPool().filter(x => x.de !== k.de), 3).map(x => x.de)]);
    const box = optionen(opts, (t) => { wahl = t; setKnopf('Prüfen', true, () => { markiere(box, k.de, wahl); fertig(wahl === k.de); }); });
    add(el, h('p', { class: 'aufgabe' }, 'Was bedeutet das?'), h('div', { class: 'karte-es' }, h('p', { class: 'satz gross', lang: 'es' }, k.es), audio(k.es)), box);
    setKnopf('Prüfen', false, null);
    setTimeout(() => { if (S) sprich(k.es); }, 250);
  } else if (schritt.modus === 'wahl-de') {
    let wahl = null;
    const opts = shuffle([k.es, ...pick(ablenkPool().filter(x => norm(x.es) !== norm(k.es)), 3).map(x => x.es)]);
    const box = optionen(opts, (t) => { wahl = t; setKnopf('Prüfen', true, () => { markiere(box, k.es, wahl); fertig(wahl === k.es); }); });
    add(el, h('p', { class: 'aufgabe' }, 'Wie sagt man auf Spanisch:'), h('p', { class: 'satz gross' }, k.de), box);
    setKnopf('Prüfen', false, null);
  } else if (schritt.modus === 'tippen') {
    const loes = k.es.split(' / ');
    const { inp, sonder } = eingabeFeld(() => { if (!knopf().disabled) knopf().click(); });
    const pruefen = () => { if (S.beantwortet) return; const r = vergleiche(inp.value, loes); tastaturZu(inp); inp.classList.add(r.ok ? 'ok' : 'nein'); fertig(r.ok, { hinweis: r.hinweis, erklaerung: r.erklaerung }); };
    inp.addEventListener('input', () => setKnopf('Prüfen', inp.value.trim().length > 0, pruefen));
    add(el, h('p', { class: 'aufgabe' }, 'Schreib auf Spanisch:'), h('p', { class: 'satz gross' }, k.de), inp, sonder);
    setKnopf('Prüfen', false, pruefen);
    setTimeout(() => { if (matchMedia('(pointer: fine)').matches) inp.focus(); }, 60);
  } else if (schritt.modus === 'bauen') {
    const extra = pick(ablenkPool().flatMap(x => bausteine(x.es)).filter(w => !norm(k.es).split(' ').includes(norm(w))), 2);
    uBauen(el, { es: k.es, de: k.de, extra, hinweis, nachher: (ok) => kartenErgebnis(schritt, ok) });
  } else {
    // Karteikarte: erst selbst erinnern, dann aufdecken und ehrlich bewerten
    const rueck = h('div', { class: 'karte-rueck', hidden: true }, h('p', { class: 'satz gross', lang: 'es' }, k.es), audio(k.es), hinweis ? h('p', { class: 'tipp' }, hinweis) : null);
    const bewerten = h('div', { class: 'selbst-knoepfe', hidden: true },
      h('button', { class: 'btn schlecht', type: 'button', onclick: () => { bewerten.remove(); fertig(false); } }, 'Wusste ich nicht'),
      h('button', { class: 'btn gut', type: 'button', onclick: () => { bewerten.remove(); fertig(true); } }, 'Gewusst'));
    S.tasten = [];
    add(el, h('p', { class: 'aufgabe' }, 'Erinnere dich – wie heißt das auf Spanisch? Sag es laut!'), h('div', { class: 'karteikarte' }, h('p', { class: 'satz gross' }, k.de), rueck), bewerten);
    setKnopf('Aufdecken', true, () => {
      rueck.hidden = false; bewerten.hidden = false; knopf().hidden = true; sprich(k.es);
      S.tasten = [...bewerten.querySelectorAll('button')];
    });
  }
}

// ---------- Abschluss ----------
function abschluss() {
  const s = S;
  s.fertig = true;
  const gesamt = s.richtig + s.falsch;
  const quote = gesamt ? Math.round(s.richtig / gesamt * 100) : 100;
  const minuten = Math.max(1, Math.round((sekundenHeute() - s.sekStart) / 60));
  let neueKarten = 0, titel = '¡Muy bien!', text = '';
  if (s.art === 'lektion') {
    const alt = P.lektionen[s.lek.id];
    P.lektionen[s.lek.id] = { fertig: alt?.fertig || heute(), best: Math.max(alt?.best || 0, quote / 100), n: (alt?.n || 0) + 1 };
    for (const k of kartenVon(s.lek.id)) if (!P.karten[k.id]) { P.karten[k.id] = [1, heuteNr() + 1, 0, 0]; neueKarten++; }
    if (s.falsch === 0) erfolg('perfekt');
    const e = einheitVon(s.lek);
    const einheitFertig = e.lektionen.every(l => erledigt(l.id));
    titel = einheitFertig && !alt ? '¡Einheit geschafft!' : quote >= 90 ? '¡Excelente!' : quote >= 70 ? '¡Muy bien!' : '¡Bien hecho!';
    text = einheitFertig && !alt ? `Ziel erreicht: ${e.ziel}` : `Lektion „${s.lek.titel}“ abgeschlossen.`;
  } else if (s.art === 'wdh') {
    P.stats.wiederholt++;
    titel = '¡Repaso hecho!';
    text = 'Wiederholung erledigt. Die Karten kommen wieder, kurz bevor du sie vergessen würdest.';
  } else {
    P.stats.runden++;
    titel = '¡Tiempo!';
    text = 'Fünf Minuten geschafft – kleine Runden wie diese wirken über die Zeit am meisten.';
  }
  tagGeschafft();
  pruefeErfolge();
  speichern();
  ton('fertig');
  konfetti();
  const naechste = s.art === 'lektion' ? naechsteLektion() : null;
  const inhalt = $('#s-inhalt');
  feedbackLeeren();
  $('#s-balken').style.width = '100%';
  inhalt.replaceChildren(h('div', { class: 'schritt abschluss' },
    h('div', { class: 'medaille' }, icon('star')),
    h('h2', {}, titel),
    h('p', { class: 'ziel' }, text),
    h('div', { class: 'werte' },
      h('div', {}, h('b', {}, `${quote} %`), h('span', {}, 'richtig')),
      h('div', {}, h('b', {}, `${minuten} min`), h('span', {}, 'geübt')),
      h('div', {}, h('b', {}, String(serieAktuell())), h('span', {}, serieAktuell() === 1 ? 'Tag Serie' : 'Tage Serie')),
      s.art === 'lektion' ? h('div', {}, h('b', {}, `+${neueKarten}`), h('span', {}, 'Karten')) : null),
    s.art === 'lektion' && neueKarten ? h('p', { class: 'tipp' }, 'Die neuen Wörter und Sätze kommen ab morgen in deiner Wiederholung.') : null,
    naechste && s.art === 'lektion' ? h('button', { class: 'btn leise breit', type: 'button', onclick: () => { S = null; startLektion(naechste.id); } }, `Nächste Lektion: ${naechste.titel}`) : null,
  ));
  setKnopf('Fertig', true, () => schliesseSitzung(false));
  knopf().focus({ preventScroll: true });
}

// ---------- Tastatur ----------
// iPhone: Bei offener Bildschirmtastatur die Sitzung auf den sichtbaren Bereich verkleinern,
// damit Ergebnis und „Weiter“-Knopf nicht hinter der Tastatur verschwinden.
if (window.visualViewport) {
  const passe = () => {
    const ov = $('#sitzung'); if (!ov) return;
    const vv = visualViewport, tastatur = innerHeight - vv.height > 80;
    ov.style.height = tastatur ? vv.height + 'px' : '';
    ov.style.top = tastatur ? vv.offsetTop + 'px' : '';
    ov.style.bottom = tastatur ? 'auto' : '';
  };
  visualViewport.addEventListener('resize', passe);
  visualViewport.addEventListener('scroll', passe);
}

addEventListener('keydown', (e) => {
  if ($('.modal')) { if (e.key === 'Escape') $('.modal .leise')?.click(); return; }
  if (!S) return;
  const imFeld = e.target.matches?.('input, textarea');
  if (e.key === 'Escape') { e.preventDefault(); schliesseSitzung(true); return; }
  if (e.key === 'Enter' && !imFeld) {
    const b = knopf();
    if (!b.hidden && !b.disabled && document.activeElement !== b) { e.preventDefault(); b.click(); }
    return;
  }
  if (imFeld) return;
  if (/^[1-9]$/.test(e.key) && S.tasten?.[+e.key - 1] && !S.beantwortet) { e.preventDefault(); S.tasten[+e.key - 1].click(); }
  if (e.key === 'Backspace' && S.zurueck) { e.preventDefault(); S.zurueck(); }
});

// ---------- Hauptansichten ----------
function zeichne() {
  if (S) return;
  document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.ansicht === ansicht ? 'page' : 'false'));
  const serie = serieAktuell();
  $('#serie-n').textContent = serie;
  $('#serie').classList.toggle('aus', serie === 0);
  $('#serie').title = serie ? `${serie} ${serie === 1 ? 'Tag' : 'Tage'} in Folge gelernt` : 'Noch keine Serie – heute starten?';
  const main = $('#main');
  main.replaceChildren();
  ({ heute: zeigeHeute, kurs: zeigeKurs, nachschlagen: zeigeNachschlagen, auto: AUTO.zeigeSeite, mehr: zeigeMehr })[ansicht](main);
  setWo(sp.anzeige || 'lokal');
}

function zielRing() {
  const ziel = P.einst.ziel, sek = sekundenHeute();
  const anteil = Math.min(1, sek / (ziel * 60));
  const r = 34, u = 2 * Math.PI * r;
  return h('div', { class: 'ring' + (anteil >= 1 ? ' voll' : ''), html: `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="${r}" class="ring-bg"/><circle cx="40" cy="40" r="${r}" class="ring-fg" stroke-dasharray="${u}" stroke-dashoffset="${u * (1 - anteil)}"/></svg><div class="ring-text"><b>${Math.floor(sek / 60)}</b><span>von ${ziel} min</span></div>` });
}
function gruss() {
  const st = new Date().getHours();
  return st < 13 ? ['¡Buenos días!', 'Guten Morgen!'] : st < 20 ? ['¡Buenas tardes!', 'Guten Tag!'] : ['¡Buenas noches!', 'Guten Abend!'];
}
function erinnerung() {
  const min = minutenHeute(), ziel = P.einst.ziel, s = serieAktuell(), heuteDabei = P.serie.letzter === heute();
  if (min >= ziel) return 'Tagesziel geschafft! Alles, was jetzt noch kommt, ist Bonus.';
  if (!anzahlErledigt() && !Object.keys(P.tage).length) return 'Schön, dass du da bist! Fang ganz entspannt an – die erste Lektion dauert nur ein paar Minuten.';
  if (heuteDabei) return `Heute warst du schon dabei. Noch ${ziel - min} ${ziel - min === 1 ? 'Minute' : 'Minuten'} bis zum Tagesziel – nur wenn du Lust hast.`;
  if (s > 0) return `${s} ${s === 1 ? 'Tag' : 'Tage'} in Folge – eine kleine Runde reicht, um heute weiterzumachen.`;
  return pick(['Schön, dass du wieder da bist! Schon fünf Minuten am Tag machen einen Unterschied.', 'Kein Stress: Eine kurze Runde zwischendurch zählt genauso.', 'Ein paar Sätze heute – und du verstehst morgen ein bisschen mehr.'], 1)[0];
}
function wochenstreifen() {
  const t = heuteNr();
  const tage = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const freeze = new Set(P.serie.freezeTage || []);
  return h('div', { class: 'woche', 'aria-label': 'Die letzten sieben Tage' }, Array.from({ length: 7 }, (_, i) => {
    const nr = t - 6 + i, d = nrZuYmd(nr);
    const wt = tage[(new Date(nr * 864e5).getUTCDay() + 6) % 7];
    const art = P.tage[d] > 0 || (d === P.serie.letzter) ? 'an' : freeze.has(d) ? 'pause' : '';
    return h('div', { class: 'tag ' + art + (nr === t ? ' heute' : ''), title: art === 'pause' ? 'Pause-Tag' : '' }, h('span', { class: 'punkt' }, art === 'an' ? icon('check') : art === 'pause' ? icon('snow') : null), h('small', {}, wt));
  }));
}
function zeigeHeute(main) {
  const [g, gDe] = gruss();
  const lek = naechsteLektion();
  const fae = faellige().length;
  const gelernt = gelernteKarten().length;
  const ein = lek ? einheitVon(lek) : EINHEITEN[EINHEITEN.length - 1];
  const fertigInEinheit = ein.lektionen.filter(l => erledigt(l.id)).length;
  const satzPool = gelernt ? gelernteKarten().map(id => KARTEN.get(id)).filter(k => k.art === 'satz') : LEKTIONEN[0].saetze;
  const satz = satzPool[(heuteNr() * 7) % Math.max(1, satzPool.length)];
  add(main, 
    h('section', { class: 'hallo' },
      h('div', { class: 'hallo-text' }, h('h1', { lang: 'es' }, g), h('p', { class: 'gruss-de' }, gDe), h('p', { class: 'erinnerung' }, erinnerung())),
      zielRing()),
    h('section', { class: 'aktionen' },
      lek ? h('button', { class: 'aktion haupt', type: 'button', onclick: () => startLektion(lek.id) },
        h('span', { class: 'a-icon' }, icon('arrow')),
        h('span', { class: 'a-text' }, h('b', {}, anzahlErledigt() ? 'Weiter lernen' : 'Erste Lektion starten'), h('small', {}, `Einheit ${ein.nr} · ${lek.titel}`)))
        : h('div', { class: 'aktion haupt fertig' }, h('span', { class: 'a-icon' }, icon('star')), h('span', { class: 'a-text' }, h('b', {}, '¡Enhorabuena!'), h('small', {}, 'Alle Lektionen geschafft – wiederhole, damit es sitzt.'))),
      h('button', { class: 'aktion', type: 'button', onclick: () => startWiederholung(true), disabled: !gelernt },
        h('span', { class: 'a-icon gruen' }, icon('repeat')),
        h('span', { class: 'a-text' }, h('b', {}, 'Wiederholen'), h('small', {}, !gelernt ? 'Nach der ersten Lektion geht’s los' : fae ? `${fae} ${fae === 1 ? 'Karte' : 'Karten'} fällig` : 'Nichts fällig – freiwillig üben')),
        fae ? h('span', { class: 'badge' }, String(fae)) : null),
      h('button', { class: 'aktion', type: 'button', onclick: startSchnell },
        h('span', { class: 'a-icon gelb' }, icon('bolt')),
        h('span', { class: 'a-text' }, h('b', {}, '5-Minuten-Schnellrunde'), h('small', {}, 'Gemischte Übungen aus allem, was du kannst'))),
      AUTO.aktionKarte(() => { ansicht = 'auto'; zeichne(); scrollTo({ top: 0 }); })),
    h('section', { class: 'karte-block' },
      h('div', { class: 'block-kopf' }, h('h2', {}, 'Diese Woche'), h('span', { class: 'freeze ' + (freezeFrei(heuteNr()) ? '' : 'weg') }, icon('snow'), freezeFrei(heuteNr()) ? '1 Pause-Tag frei' : 'Pause-Tag genutzt')),
      wochenstreifen(),
      h('p', { class: 'tipp' }, 'Ein verpasster Tag pro Woche unterbricht deine Serie nicht.')),
    h('section', { class: 'karte-block einheit-block', onclick: () => { ansicht = 'kurs'; offeneEinheit = ein.id; zeichne(); } },
      h('div', { class: 'block-kopf' }, h('h2', {}, `Einheit ${ein.nr}: ${ein.titel}`), h('span', { class: 'zahl' }, `${fertigInEinheit}/${ein.lektionen.length}`)),
      h('p', { class: 'ziel klein' }, ein.ziel),
      h('div', { class: 'balken' }, h('i', { style: `width:${fertigInEinheit / ein.lektionen.length * 100}%` }))),
    satz ? h('section', { class: 'karte-block satz-tag' },
      h('div', { class: 'block-kopf' }, h('h2', {}, gelernt ? 'Satz des Tages' : 'Dein erster Satz'), audio(satz.es)),
      h('p', { class: 'satz', lang: 'es' }, satz.es), h('p', { class: 'aufgabe klein' }, satz.de)) : null,
    h('section', { class: 'mini-stats' },
      h('div', {}, h('b', {}, String(anzahlErledigt())), h('span', {}, `von ${LEKTIONEN.length} Lektionen`)),
      h('div', {}, h('b', {}, String(gelernt)), h('span', {}, 'Wörter & Sätze')),
      h('div', {}, h('b', {}, String(Object.keys(P.erfolge).length)), h('span', {}, 'Erfolge'))),
  );
}

let offeneEinheit = null;
function zeigeKurs(main) {
  const next = naechsteLektion();
  if (!offeneEinheit) offeneEinheit = next ? next.einheit : EINHEITEN[0].id;
  add(main, h('h1', { class: 'seiten-titel' }, 'Kurs · Niveau A1'),
    h('p', { class: 'seiten-text' }, `${EINHEITEN.length} Einheiten mit je einem Alltagsziel. Du kannst jede Lektion jederzeit öffnen – empfohlen ist die Reihenfolge.`),
    EINHEITEN.map(e => {
      const fertig = e.lektionen.filter(l => erledigt(l.id)).length;
      const offen = offeneEinheit === e.id;
      return h('section', { class: 'einheit' + (offen ? ' offen' : '') + (fertig === e.lektionen.length ? ' komplett' : '') },
        h('button', { class: 'einheit-kopf', type: 'button', 'aria-expanded': String(offen), onclick: () => { offeneEinheit = offen ? '-' : e.id; zeichne(); } },
          h('span', { class: 'nr' }, fertig === e.lektionen.length ? icon('check') : String(e.nr)),
          h('span', { class: 'e-text' }, h('b', {}, e.titel), h('small', {}, e.ziel), h('span', { class: 'balken' }, h('i', { style: `width:${fertig / e.lektionen.length * 100}%` }))),
          h('span', { class: 'zahl' }, `${fertig}/${e.lektionen.length}`)),
        offen ? h('ol', { class: 'lektionen' }, e.lektionen.map(l => {
          const st = P.lektionen[l.id];
          return h('li', {}, h('button', { class: 'lektion' + (st ? ' fertig' : '') + (next?.id === l.id ? ' naechste' : ''), type: 'button', onclick: () => startLektion(l.id) },
            h('span', { class: 'l-status' }, st ? icon('check') : String(l.nr)),
            h('span', { class: 'l-text' }, h('b', {}, l.titel), h('small', {}, st ? `Geschafft · bestes Ergebnis ${Math.round((st.best || 0) * 100)} % · nochmal üben` : next?.id === l.id ? 'Als Nächstes dran' : l.regel.titel)),
            icon('arrow', 'ic pfeil')));
        })) : null);
    }));
}

let nsTab = 'saetze', nsSuche = '', nsNurGelernt = false;
function zeigeNachschlagen(main) {
  const tabs = [['saetze', 'Sätze'], ['grammatik', 'Grammatik'], ['woerter', 'Wörter'], ['aussprache', 'Aussprache']];
  add(main, h('h1', { class: 'seiten-titel' }, 'Nachschlagen'),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, t]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': String(nsTab === id), onclick: () => { nsTab = id; zeichne(); } }, t))));
  const box = h('div', { class: 'ns' });
  add(main, box);
  if (nsTab === 'saetze') {
    add(box, h('p', { class: 'seiten-text' }, 'Nützliche Sätze nach Situation. Tippe auf ▶ zum Anhören.'));
    for (const e of EINHEITEN) {
      const saetze = e.lektionen.flatMap(l => l.saetze.map(s => ({ ...s, gelernt: erledigt(l.id) })));
      add(box, h('details', { class: 'gruppe', open: e.lektionen.some(l => erledigt(l.id)) || e.nr === 1 },
        h('summary', {}, h('b', {}, e.kurz), h('small', {}, `${saetze.length} Sätze`)),
        h('ul', { class: 'phrasen' }, saetze.map(s => h('li', { class: s.gelernt ? '' : 'neu' }, h('div', {}, h('b', { lang: 'es' }, s.es), h('span', {}, s.de)), audio(s.es))))));
    }
    for (const g of PHRASEN_EXTRA) add(box, h('details', { class: 'gruppe' }, h('summary', {}, h('b', {}, g.titel), h('small', {}, `${g.saetze.length} Sätze`)),
      h('ul', { class: 'phrasen' }, g.saetze.map(s => h('li', {}, h('div', {}, h('b', { lang: 'es' }, s.es), h('span', {}, s.de)), audio(s.es))))));
  } else if (nsTab === 'grammatik') {
    add(box, h('p', { class: 'seiten-text' }, 'Alle Regeln aus dem Kurs. Gelernte sind markiert.'));
    for (const e of EINHEITEN) {
      add(box, h('h3', { class: 'gr-einheit' }, `${e.nr}. ${e.kurz}`));
      for (const l of e.lektionen) add(box, h('details', { class: 'gruppe regel-gruppe' + (erledigt(l.id) ? ' gelernt' : '') },
        h('summary', {}, h('b', {}, l.regel.titel), h('small', {}, erledigt(l.id) ? 'gelernt' : `Lektion ${e.nr}.${l.nr}`)),
        h('div', { class: 'regel', html: markup(l.regel.text) })));
    }
  } else if (nsTab === 'woerter') {
    const liste = h('ul', { class: 'phrasen woerter' });
    const zaehler = h('p', { class: 'seiten-text' });
    const filtern = () => {
      const q = norm(nsSuche);
      const alle = [...KARTEN.values()].filter(k => k.art === 'wort' && (!nsNurGelernt || P.karten[k.id]) && (!q || norm(k.es).includes(q) || norm(k.de).includes(q)));
      zaehler.textContent = `${alle.length} ${alle.length === 1 ? 'Wort' : 'Wörter'}`;
      liste.replaceChildren(...alle.slice(0, 300).map(k => {
        const st = P.karten[k.id];
        return h('li', {}, h('div', {}, h('b', { lang: 'es' }, k.es), h('span', {}, k.de), k.hint && P.einst.la ? h('small', {}, k.hint) : null),
          st ? h('span', { class: 'stufe', title: `Stufe ${st[0]} von ${MAX_STUFE}` }, Array.from({ length: MAX_STUFE }, (_, i) => h('i', { class: i < st[0] ? 'an' : '' }))) : null,
          audio(k.es));
      }));
    };
    const suche = h('input', { class: 'suche', type: 'search', placeholder: 'Spanisch oder Deutsch suchen …', value: nsSuche, 'aria-label': 'Wörter suchen', oninput: (e) => { nsSuche = e.target.value; filtern(); } });
    add(box, h('div', { class: 'suchzeile' }, suche,
      h('label', { class: 'schalter' }, h('input', { type: 'checkbox', checked: nsNurGelernt, onchange: (e) => { nsNurGelernt = e.target.checked; filtern(); } }), 'nur gelernte')), zaehler, liste);
    filtern();
  } else {
    add(box, h('p', { class: 'seiten-text' }, 'Spanisch spricht man fast so, wie man es schreibt. Diese Laute sind anders als im Deutschen:'),
      h('ul', { class: 'aussprache' }, AUSSPRACHE.map(a => h('li', {}, h('div', { class: 'laut' }, a.laut), h('div', {}, h('p', {}, a.regel),
        h('div', { class: 'bsp' }, a.bsp.map(b => h('button', { class: 'chip', type: 'button', lang: 'es', onclick: () => sprich(b, true) }, icon('play'), b))))))));
  }
}

function zeigeMehr(main) {
  const gesamt = P.stats.richtig + P.stats.falsch;
  const sek = Object.values(P.tage).reduce((a, b) => a + b, 0);
  add(main, h('h1', { class: 'seiten-titel' }, 'Einstellungen & Erfolge'),
    h('section', { class: 'karte-block' },
      h('h2', {}, 'Tagesziel'),
      h('div', { class: 'segment' }, [5, 10, 15].map(m => h('button', { type: 'button', 'aria-pressed': String(P.einst.ziel === m), onclick: () => { P.einst.ziel = m; speichern(); zeichne(); } }, `${m} Min.`))),
      h('p', { class: 'tipp' }, 'Gezählt wird nur aktive Lernzeit. Lieber jeden Tag ein bisschen als selten viel.')),
    h('section', { class: 'karte-block' },
      h('h2', {}, 'Ton & Aussprache'),
      h('label', { class: 'schalter zeile' }, h('input', { type: 'checkbox', checked: P.einst.ton, onchange: (e) => { P.einst.ton = e.target.checked; speichern(); if (e.target.checked) ton(true); } }), 'Töne für richtig/falsch'),
      h('label', { class: 'schalter zeile' }, h('input', { type: 'checkbox', checked: P.einst.la, onchange: (e) => { P.einst.la = e.target.checked; speichern(); } }), 'Hinweise zu Lateinamerika zeigen'),
      stimmen.length > 1 ? h('label', { class: 'feld' }, 'Stimme', h('select', { onchange: (e) => { P.einst.stimme = e.target.value; speichern(); sprich('¡Hola! ¿Qué tal?'); } },
        h('option', { value: '' }, 'automatisch (Spanien bevorzugt)'), stimmen.map(v => h('option', { value: v.name, selected: P.einst.stimme === v.name }, `${v.name} (${v.lang})`)))) : null,
      h('div', { class: 'test-zeile' }, h('span', {}, hatStimme() ? `Stimme: ${stimme()?.name || 'Spanisch'}` : TTS ? 'Keine spanische Stimme gefunden – es wird die Standardstimme versucht.' : 'Dieser Browser kann nicht vorlesen.'), audio('¡Hola! Me llamo Lucía. ¿Y tú?')),
      h('p', { class: 'tipp' }, SR ? 'Sprechübungen: Dein Browser kann Sprache erkennen. Klappt das Mikrofon nicht, bewertest du dich einfach selbst.' : 'Sprechübungen: Dein Browser hat keine Spracherkennung – du liest laut vor und bewertest dich selbst.')),
    h('section', { class: 'karte-block' },
      h('h2', {}, 'Erfolge'),
      h('div', { class: 'erfolge' }, ERFOLGE.map(e => h('div', { class: 'erfolg' + (P.erfolge[e.id] ? ' an' : '') }, icon('star', 'ic stern'), h('b', {}, e.titel), h('small', {}, e.text))))),
    h('section', { class: 'karte-block' },
      h('h2', {}, 'Statistik'),
      h('dl', { class: 'stat' },
        h('dt', {}, 'Lektionen'), h('dd', {}, `${anzahlErledigt()} von ${LEKTIONEN.length}`),
        h('dt', {}, 'Wörter & Sätze'), h('dd', {}, String(gelernteKarten().length)),
        h('dt', {}, 'Richtig beantwortet'), h('dd', {}, gesamt ? `${P.stats.richtig} (${Math.round(P.stats.richtig / gesamt * 100)} %)` : '–'),
        h('dt', {}, 'Lernzeit (letzte 120 Tage)'), h('dd', {}, `${Math.round(sek / 60)} Minuten`),
        P.stats.autoFahrten ? [h('dt', {}, 'Fahrten im Auto-Modus'), h('dd', {}, String(P.stats.autoFahrten))] : null,
        h('dt', {}, 'Längste Serie'), h('dd', {}, `${P.serie.best || 0} ${P.serie.best === 1 ? 'Tag' : 'Tage'}`))),
    h('section', { class: 'karte-block' },
      h('h2', {}, 'Speicher'),
      h('p', {}, sp.art === 'online' ? 'Dein Fortschritt ist online gespeichert und auf allen Geräten gleich, auf denen du diese Seite öffnest.' : 'Dein Fortschritt liegt im Browser dieses Geräts.'),
      h('button', { class: 'btn schlecht', type: 'button', onclick: async () => {
        if (!await frage('Wirklich den ganzen Fortschritt löschen? Lektionen, Karten, Serie und Erfolge sind dann weg.', 'Alles löschen')) return;
        const einst = P.einst; P = neu(); P.einst = einst; speichern(); flush(); toast('Fortschritt zurückgesetzt.'); zeichne();
      } }, 'Fortschritt zurücksetzen')),
    h('p', { class: 'version' }, `Spanisch ${VERSION} · ${LEKTIONEN.length} Lektionen · ${KARTEN.size} Karten`),
  );
}

// ---------- Start ----------
function aufbauen() {
  AUTO = autoModul({
    get P() { return P; }, h, add, $, toast, use, speichern, flush, zeichne, faellige, gelernteKarten, erledigt,
    heuteNr, INTERVALL, MAX_STUFE, tagGeschafft, pruefeErfolge, serieAktuell,
  });
  document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => { ansicht = b.dataset.ansicht; zeichne(); scrollTo({ top: 0 }); }));
  $('#s-zu').addEventListener('click', () => schliesseSitzung(true));
  zeichne();
}
aufbauen();
initSpeicher().then(() => { if (!S) zeichne(); });
