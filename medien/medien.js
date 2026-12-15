// Serien & Filme: persönliche Liste mit Bewertung, Notizen und Infos aus dem Internet (Deutschland).
// Speicher: online über claude.use("db") (Sammlung "medien", ein Dokument pro Titel, Einstellungen in
// "medien/_einstellungen"), sonst localStorage. Internet-Infos über claude.use("sample") mit Websuche –
// nur auf Klick, nie automatisch. Alles aus Speicher oder Web wird nur als Text eingesetzt.
// Eingebauter Katalog (katalog.js): Vorschläge beim Tippen und Grund-Infos (Staffeln, Status, Laufzeit).
// Datensicherheit: Beim Laden wird nie geschrieben. Jede Änderung schreibt nur die geänderten Felder
// (update) – Felder, die diese Version nicht kennt, bleiben erhalten. Online einmal am Tag eine
// Sicherung in "medien/_sicherung_1…3" (rollierend), zusätzlich eine Kopie im Gerät (medien.sicherung).

import { KATALOG, KATALOG_STAND } from './katalog.js';

try { if (window.self !== window.top) document.body.classList.add('embedded'); } catch { document.body.classList.add('embedded'); }

// ---------- Konstanten ----------
const COL = 'medien';
const SETTINGS_ID = '_einstellungen';
const RECS_ID = '_empfehlungen';
const LOCAL_KEY = 'medien.daten.v1';
const VIEW_KEY = 'medien.ansicht.v1';
const LOAD_TIMEOUT = 10000;
const SCHEMA_V = 1;                      // Feld `v` in jedem Dokument (Datenformat-Version)
const BACKUP_PREFIX = '_sicherung_';     // medien/_sicherung_1 … _3 (+ Teile _sicherung_1_t2 …)
const BACKUP_SLOTS = 3;
const BACKUP_MAX = 350000;               // Zeichen pro Sicherungs-Dokument (Dokumente sind begrenzt)
const LOCAL_BACKUP_KEY = 'medien.sicherung';

const ARTEN = [
  { id: 'serie', name: 'Serie', plural: 'Serien' },
  { id: 'film', name: 'Film', plural: 'Filme' },
  { id: 'reality', name: 'Reality', plural: 'Reality' },
];
const STATUS = [
  { id: 'gesehen', name: 'Gesehen' },
  { id: 'schaue', name: 'Am Schauen' },
  { id: 'nochmal', name: 'Nochmal schauen' },
  { id: 'abgebrochen', name: 'Abgebrochen' },
  { id: 'merkliste', name: 'Merkliste' },
];
const SORTS = [
  { id: 'neu', name: 'Zuletzt hinzugefügt' },
  { id: 'titel', name: 'Titel A–Z' },
  { id: 'bewertung', name: 'Bewertung' },
  { id: 'naechste', name: 'Nächster Termin' },
  { id: 'status', name: 'Status' },
];
const SERIEN_STATUS = [
  { id: 'laufend', name: 'Läuft' },
  { id: 'abgeschlossen', name: 'Abgeschlossen' },
  { id: 'abgesetzt', name: 'Abgesetzt' },
];
const QUELLEN = ['web', 'manuell', 'katalog'];
const artName = (id) => ARTEN.find(a => a.id === id)?.name || 'Serie';
const statusName = (id) => STATUS.find(s => s.id === id)?.name || '';

// ---------- Hilfen ----------
const $ = (id) => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strOrNull = (v, max = 200) => { const s = str(v, max); return s && !/^(null|unbekannt|n\/a)$/i.test(s) ? s : null; };
const intOrNull = (v, min, max) => {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
function dateOrNull(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T12:00:00');
  return isNaN(d) || d.toISOString().slice(0, 10) !== v ? null : v;
}
function httpsUrl(v) {
  if (typeof v !== 'string' || !/^https:\/\//i.test(v.trim())) return null;
  try { const u = new URL(v.trim()); return u.protocol === 'https:' ? u.href : null; } catch { return null; }
}
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function fmtDate(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; }
function relDays(iso) {
  const a = new Date(todayIso() + 'T12:00:00'), b = new Date(iso + 'T12:00:00');
  const d = Math.round((b - a) / 864e5);
  if (d === 0) return 'heute';
  if (d === 1) return 'morgen';
  if (d === -1) return 'gestern';
  return d > 0 ? `in ${d} Tagen` : `vor ${-d} Tagen`;
}
const newId = (p = 'm') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
function deepMerge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : clone(v);
  return out;
}
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

let toastTimer = 0;
function toast(msg, ms = 3800) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- Datenmodell ----------
// Einträge aus dem Speicher sind nicht vertrauenswürdig: hier auf erwartete Typen gebracht.
function normEntry(d) {
  d = isObj(d) ? d : {};
  return {
    titel: str(d.titel, 160) || '(ohne Titel)',
    art: ARTEN.some(a => a.id === d.art) ? d.art : 'serie',
    liste: str(d.liste, 40),
    status: STATUS.some(s => s.id === d.status) ? d.status : 'gesehen',
    bewertung: intOrNull(d.bewertung, 0, 5) ?? 0,
    gesehenWann: str(d.gesehenWann, 60),
    staffelnGesehen: str(d.staffelnGesehen, 40),
    notizen: str(d.notizen, 4000),
    tags: Array.isArray(d.tags) ? d.tags.map(t => str(t, 40)).filter(Boolean).slice(0, 20) : [],
    hinzugefuegt: str(d.hinzugefuegt, 40) || '',
    geaendert: str(d.geaendert, 40) || '',
    info: normInfo(d.info),
    infoStand: str(d.infoStand, 40) || '',
    infoQuelle: QUELLEN.includes(d.infoQuelle) ? d.infoQuelle : '',
  };
}
function normAusstr(o) {
  if (!isObj(o)) return null;
  const datum = dateOrNull(o.datum), sender = strOrNull(o.sender, 60);
  return datum || sender ? { datum, sender } : null;
}
function normInfo(o) {
  if (!isObj(o)) return null;
  const ns = isObj(o.neueStaffel) ? {
    angekuendigt: o.neueStaffel.angekuendigt === true,
    staffel: intOrNull(o.neueStaffel.staffel, 1, 500),
    datum: dateOrNull(o.neueStaffel.datum),
    zeitraum: strOrNull(o.neueStaffel.zeitraum, 60),
    anbieter: strOrNull(o.neueStaffel.anbieter, 60),
  } : null;
  const seen = new Set();
  const quellen = (Array.isArray(o.quellen) ? o.quellen : []).map(q => {
    const url = httpsUrl(isObj(q) ? q.url : q);
    return url ? { url, titel: str(isObj(q) ? (q.titel ?? q.title) : '', 120) } : null;
  }).filter(q => q && !seen.has(q.url) && seen.add(q.url)).slice(0, 10);
  const status = typeof o.status === 'string' ? o.status.trim().toLowerCase() : null;
  const startJahr = intOrNull(o.startJahr, 1880, 2100);
  let endJahr = intOrNull(o.endJahr, 1880, 2100);
  if (startJahr && endJahr && endJahr < startJahr) endJahr = null;
  return {
    gefunden: o.gefunden !== false,
    originaltitel: strOrNull(o.originaltitel, 160),
    jahr: intOrNull(o.jahr, 1880, 2100),
    status: SERIEN_STATUS.some(x => x.id === status) ? status : null,
    startJahr,
    endJahr,
    beschreibung: strOrNull(o.beschreibung, 700),
    staffeln: intOrNull(o.staffeln, 0, 500),
    folgen: intOrNull(o.folgen, 0, 20000),
    zuletzt: normAusstr(o.zuletzt),
    naechste: normAusstr(o.naechste),
    streaming: (Array.isArray(o.streaming) ? o.streaming : []).map(s => isObj(s) ? {
      anbieter: strOrNull(s.anbieter, 60), art: strOrNull(s.art, 30),
    } : null).filter(s => s && s.anbieter).slice(0, 12),
    neueStaffel: ns && (ns.angekuendigt || ns.staffel || ns.datum || ns.zeitraum) ? ns : null,
    termine: normTermine(o.termine),
    hinweis: strOrNull(o.hinweis, 300),
    sender: strOrNull(o.sender, 60),   // Sender/Plattform in DE (aus dem Katalog)
    quellen,
  };
}
// Streaming-Termine: neue Folgen, Staffelstart/-finale, Filmstart (Fernsehen wird nicht angezeigt –
// alte Felder "zuletzt"/"naechste" bleiben gespeichert, werden aber nicht mehr gezeigt)
const TERMIN_ARTEN = ['folge', 'staffelstart', 'staffelfinale', 'film'];
function normTermine(v) {
  const seen = new Set();
  return (Array.isArray(v) ? v : []).map(t => {
    if (!isObj(t)) return null;
    const datum = dateOrNull(t.datum);
    if (!datum) return null;
    const art = TERMIN_ARTEN.includes(t.art) ? t.art : (intOrNull(t.folge, 0, 5000) != null ? 'folge' : 'staffelstart');
    return { datum, anbieter: strOrNull(t.anbieter, 60), staffel: intOrNull(t.staffel, 0, 500), folge: intOrNull(t.folge, 0, 5000), titel: strOrNull(t.titel, 120), art };
  }).filter(t => { if (!t) return false; const k = [t.datum, t.art, t.staffel, t.folge].join('|'); return !seen.has(k) && seen.add(k); })
    .sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0).slice(0, 30);
}
function terminKurz(t) {
  if (t.art === 'film') return 'Filmstart';
  if (t.art === 'staffelstart') return t.staffel ? `Start St. ${t.staffel}` : 'Staffelstart';
  if (t.art === 'staffelfinale') return t.staffel ? `Finale St. ${t.staffel}` : 'Finale';
  return [t.staffel != null ? 'S' + t.staffel : '', t.folge != null ? 'F' + t.folge : ''].join(' ').trim() || 'Neue Folge';
}
function terminText(t) {
  if (t.art === 'film') return 'Filmstart';
  if (t.art === 'staffelstart') return t.staffel ? `Staffelstart Staffel ${t.staffel}` : 'Staffelstart';
  if (t.art === 'staffelfinale') return t.staffel ? `Staffelfinale Staffel ${t.staffel}` : 'Staffelfinale';
  return terminKurz(t) + (t.titel ? ` „${t.titel}“` : '');
}
// Alle Termine eines Eintrags (auch vergangene) – für Kalender; neue Staffel mit Datum zählt mit
function termineOf(e) {
  const i = e.info, out = [];
  if (!i) return out;
  for (const t of i.termine || []) out.push({ ...t, kind: 'folge' });
  const ns = i.neueStaffel;
  if (ns?.datum && !out.some(t => t.datum === ns.datum && t.art === 'staffelstart'))
    out.push({ datum: ns.datum, art: 'staffelstart', staffel: ns.staffel, folge: null, titel: null, anbieter: ns.anbieter || i.streaming[0]?.anbieter || null, kind: 'staffel' });
  return out.sort((a, b) => a.datum < b.datum ? -1 : 1);
}
// Nächste Termine ab heute; angekündigte Staffel ohne Datum am Ende
function upcoming(e) {
  const t = todayIso();
  const out = termineOf(e).filter(x => x.datum >= t).map(x => ({ datum: x.datum, kind: x.art === 'folge' ? 'folge' : 'staffel', staffel: x.staffel, t: x, text: x.anbieter || '' }));
  const ns = e.info?.neueStaffel;
  if (e.art !== 'film' && ns && !ns.datum && (ns.angekuendigt || ns.staffel)) out.push({ datum: null, kind: 'staffel', staffel: ns.staffel, text: ns.zeitraum || '' });
  return out;
}
const nextDate = (e) => upcoming(e).map(u => u.datum).filter(Boolean).sort()[0] || null;

// ---------- Katalog ----------
// Vergleichsform: klein, ohne Akzente, nur Buchstaben/Ziffern ("Göhte" → "gohte", "&" → "und")
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ß/g, 'ss').replace(/&/g, ' und ').replace(/[^a-z0-9]+/g, ' ').trim();
const KAT = KATALOG.map((k, i) => ({ k, i, t: fold(k.t), o: k.o ? fold(k.o) : '', a: (k.a || []).map(fold), sd: k.sd ? fold(k.sd) : '' }));
const serienArtig = (art) => art !== 'film';

// Vorschläge: Titel-Anfang > Wortanfang > irgendwo im Titel > Abkürzung/anderer Name
function katalogSuche(text, max = 8) {
  const q = fold(text);
  if (!q) return [];
  const words = q.split(' ');
  const ws = (hay) => hay.startsWith(q) || hay.includes(' ' + q);
  const out = [];
  for (const x of KAT) {
    let r = -1;
    if (x.t === q || x.o === q || x.a.includes(q)) r = 0;
    else if (x.t.startsWith(q)) r = 1;
    else if (x.o.startsWith(q)) r = 1.5;
    else if (q.length < 2) r = -1;
    else if (ws(x.t) || ws(x.o)) r = 2;
    else if (x.t.includes(q) || x.o.includes(q)) r = 3;
    else if (words.length > 1 && words.every(w => [x.t, x.o, ...x.a].some(h => h.startsWith(w) || h.includes(' ' + w)))) r = 3.5;
    else if (x.a.some(ws)) r = 4;
    else if (x.a.some(a => a.includes(q))) r = 5;
    else if (x.sd && (x.sd.startsWith(q) || x.sd.includes(' ' + q))) r = 6; // Sender, z. B. "rtl", "joyn"
    if (r >= 0) out.push([r, x]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].i - b[1].i).slice(0, max).map(([, x]) => x.k);
}

// Passender Katalog-Eintrag zu einem gespeicherten Titel (genauer Name, Originaltitel oder Abkürzung)
const katCache = new Map();
function katalogFind(titel, art) {
  const key = art + '|' + titel;
  if (katCache.has(key)) return katCache.get(key);
  const f = fold(titel);
  let best = null, bestScore = -1;
  if (f) for (const x of KAT) {
    const viaT = x.t === f;
    if (!viaT && x.o !== f && !x.a.includes(f)) continue;
    if (serienArtig(art) !== serienArtig(x.k.k)) continue;
    const score = (viaT ? 2 : 0) + (x.k.k === art ? 1 : 0);
    if (score > bestScore) { best = x.k; bestScore = score; }
  }
  katCache.set(key, best);
  return best;
}
function katalogInfo(k) {
  const film = k.k === 'film';
  return normInfo({
    gefunden: true, originaltitel: k.o || null, jahr: k.j ?? null,
    staffeln: film ? null : k.s ?? null, status: film ? null : k.st ?? null,
    startJahr: film ? null : k.j ?? null, endJahr: film ? null : k.e ?? null, sender: k.sd || null, quellen: [],
  });
}
// Was angezeigt wird: gespeicherte Infos, Lücken (Status, Laufzeit, Staffeln) aus dem Katalog ergänzt.
// Ohne gespeicherte Infos: nur Katalog. Geschrieben wird dabei nichts.
function displayInfo(e) {
  const k = katalogFind(e.titel, e.art);
  if (!e.info) return k ? { info: katalogInfo(k), quelle: 'katalog', kat: k, ergaenzt: false } : null;
  const i = { ...e.info };
  let ergaenzt = false;
  if (k) {
    const ki = katalogInfo(k);
    if (serienArtig(e.art)) {
      if (!i.status && ki.status) { i.status = ki.status; if (i.endJahr == null) i.endJahr = ki.endJahr; ergaenzt = true; }
      if (i.startJahr == null && ki.startJahr != null) { i.startJahr = ki.startJahr; ergaenzt = true; }
      if (i.staffeln == null && ki.staffeln != null) { i.staffeln = ki.staffeln; ergaenzt = true; }
      if (!i.sender && ki.sender) i.sender = ki.sender;
    } else if (i.jahr == null && ki.jahr != null) { i.jahr = ki.jahr; ergaenzt = true; }
  }
  return { info: i, quelle: e.infoQuelle || 'manuell', kat: ergaenzt ? k : null, ergaenzt };
}
function jahreText(i) {
  const start = i.startJahr ?? i.jahr, end = i.endJahr;
  if (i.status === 'laufend') return start ? `seit ${start}` : '';
  if (start && end) return start === end ? String(start) : `${start}–${end}`;
  return start ? `ab ${start}` : '';
}
const staffelnText = (n) => `${n} ${n === 1 ? 'Staffel' : 'Staffeln'}`;
// "Abgeschlossen · 8 Staffeln · 2011–2019", "Läuft · 5 Staffeln · seit 2016", "Film · 2001"
function statusParts(art, i) {
  if (!i) return null;
  if (art === 'film') return i.jahr ? { label: 'Film', rest: [String(i.jahr)], cls: 'film' } : null;
  const st = SERIEN_STATUS.find(x => x.id === i.status);
  const jahre = jahreText(i);
  const rest = [i.staffeln != null ? staffelnText(i.staffeln) : '', jahre].filter(Boolean);
  if (!st && !rest.length) return null;
  return { label: st?.name || '', rest, cls: st?.id || 'offen' };
}
function neueStaffelText(i) {
  const ns = i?.neueStaffel;
  if (!ns || !(ns.angekuendigt || ns.staffel)) return '';
  if (ns.datum && ns.datum < todayIso()) return '';
  const wann = ns.datum ? fmtDate(ns.datum) : ns.zeitraum || '';
  return `Neue Staffel angekündigt${ns.staffel ? ': Staffel ' + ns.staffel : ''}${wann ? ` (${wann})` : ''}`;
}
function quelleText(d, stand) {
  if (d.quelle === 'katalog') return `Katalog · Stand ${KATALOG_STAND}`;
  const base = d.quelle === 'web' ? `Internet${stand ? ' · Stand ' + fmtDate(stand.slice(0, 10)) : ''}` : 'selbst eingetragen';
  return d.ergaenzt ? `${base} · ergänzt aus Katalog` : base;
}
// Status-Zeile für Karte und Editor
function statusBox(art, d, stand) {
  if (!d) return null;
  const p = statusParts(art, d.info);
  const ns = art === 'film' ? '' : neueStaffelText(d.info);
  if (!p && !ns) return null;
  return h('div', { class: 'sstat' },
    p ? h('p', { class: 'sst sst-' + p.cls },
      p.label ? h('b', { text: p.label }) : null,
      (p.label && p.rest.length ? ' · ' : '') + p.rest.join(' · '),
      h('small', { class: 'sst-q', text: quelleText(d, stand) })) : null,
    ns ? h('p', { class: 'up st', text: ns }) : null);
}

// ---------- Zustand ----------
const items = new Map();       // id -> normalisierter Eintrag (zum Anzeigen)
const raws = new Map();        // id -> gespeichertes Dokument, unverändert (auch unbekannte Felder)
const rawSig = new Map();      // id -> JSON des gespeicherten Dokuments (Änderungserkennung)
const backups = new Map();     // _sicherung_* -> Dokument
let kategorien = [];           // [{id, name}]
let meineAnbieter = [];        // Namen der eigenen Streaming-Dienste (Einstellungen "anbieter")
let ausgeblendet = [];         // Vorschläge mit "Kein Interesse" (Einstellungen "ausgeblendet")
let recs = null;               // letzte Empfehlungen (medien/_empfehlungen)
let settingsLoaded = false;    // Einstellungen gelesen (online: Antwort nicht aus dem Cache)
let dataLoaded = false;
const view = Object.assign({ rubrik: 'alle', status: 'alle', sort: 'neu', anbieter: 'alle', meine: false, calVorschlag: true, tab: 'liste', q: '' },
  (() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; } })(), { q: '' });
const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ rubrik: view.rubrik, status: view.status, sort: view.sort, anbieter: view.anbieter, meine: view.meine, calVorschlag: view.calVorschlag, tab: view.tab })); } catch { /* voll */ } };
const busy = new Set();        // Titel, die gerade aktualisiert werden
let openId = null;             // aufgeklappter Eintrag (immer nur einer)
const openSrc = new Set();     // aufgeklappte Quellen-Listen

// ---------- Speicher ----------
// Gemeinsame Schnittstelle: kind, set(id, data), update(id, patch), remove(id), setSettings(obj)
const queues = new Map();      // eine Schreibaktion pro Dokument gleichzeitig
function enqueue(key, fn) {
  const prev = queues.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  queues.set(key, next);
  next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => {});
  return next;
}

function readLocal() {
  try {
    const o = JSON.parse(localStorage.getItem(LOCAL_KEY));
    return isObj(o) ? { ...o, eintraege: isObj(o.eintraege) ? o.eintraege : {}, kategorien: Array.isArray(o.kategorien) ? o.kategorien : [] } : null;
  } catch { return null; }
}

function makeLocalStore(onData) {
  let state = readLocal() || { eintraege: {}, kategorien: [] };
  const emit = () => onData(new Map(Object.entries(state.eintraege)), { kategorien: state.kategorien, anbieter: state.anbieter, ausgeblendet: state.ausgeblendet }, { loaded: true }, null, state.empfehlungen);
  const save = () => {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); }
    catch { throw { code: 'quota_exceeded', message: 'Speicher des Browsers ist voll.' }; }
    emit();
  };
  addEventListener('storage', (e) => { if (e.key === LOCAL_KEY) { state = readLocal() || state; emit(); } });
  queueMicrotask(emit);
  return {
    kind: 'lokal',
    set: async (id, data) => { state.eintraege[id] = clone(data); save(); },
    update: async (id, patch) => {
      if (!state.eintraege[id]) throw { code: 'invalid_argument', message: 'Eintrag gibt es nicht mehr.' };
      state.eintraege[id] = deepMerge(state.eintraege[id], patch); save();
    },
    remove: async (id) => { delete state.eintraege[id]; save(); },
    setSettings: async (obj) => { for (const [k, v] of Object.entries(obj)) if (['kategorien', 'anbieter', 'ausgeblendet'].includes(k)) state[k] = clone(v); save(); },
    setRecs: async (data) => { state.empfehlungen = clone(data); save(); },
  };
}

// Schreib-Patch, der nichts verliert: `info` wird mit dem gespeicherten info-Objekt zusammengeführt
// (unbekannte Unterfelder bleiben), alle anderen Felder schreibt update() einzeln. `v` nie verkleinern.
function keepExtras(id, patch) {
  const old = raws.get(id);
  const out = { ...patch };
  if (isObj(patch.info) && isObj(old?.info)) out.info = { ...clone(old.info), ...patch.info };
  const ov = Number(old?.v) || 0;
  if (ov < SCHEMA_V) out.v = SCHEMA_V;
  return out;
}

function makeOnlineStore(db, onData, onProblem) {
  const col = db.collection(COL);
  let timer = setTimeout(() => onProblem('timeout'), LOAD_TIMEOUT);
  let lastSettings = null;
  col.onSnapshot((snap) => {
    const m = new Map(), bk = new Map(); let settings = null, rec = null;
    for (const d of snap.docs) {
      if (d.id === SETTINGS_ID) settings = d.data();
      else if (d.id === RECS_ID) rec = d.data();
      else if (d.id.startsWith(BACKUP_PREFIX)) bk.set(d.id, d.data());
      else if (!d.id.startsWith('_')) m.set(d.id, d.data()); // "_…" = interne Dokumente, keine Einträge
    }
    const loaded = !snap.metadata?.fromCache;
    if (loaded || settings) lastSettings = settings;
    if (loaded && timer) { clearTimeout(timer); timer = 0; onProblem(null); }
    onData(m, settings || { kategorien: null }, { loaded }, bk, rec);
  }, (err) => {
    if (timer) { clearTimeout(timer); timer = 0; }
    onProblem('error', err);
  });
  // Ein Versuch, bei "unavailable" einmal kurz später wiederholen
  const run = async (fn) => {
    try { return await fn(); }
    catch (e) {
      if (e?.code !== 'unavailable') throw e;
      await new Promise(r => setTimeout(r, 600 + Math.random() * 900));
      return fn();
    }
  };
  return {
    kind: 'online',
    set: (id, data) => run(() => col.doc(id).set(clone(data))),
    update: (id, patch) => run(() => col.doc(id).update(clone(patch))),
    remove: (id) => run(() => col.doc(id).delete()),
    // andere (auch unbekannte) Einstellungen bleiben erhalten
    setSettings: async (obj) => {
      const next = { ...clone(isObj(lastSettings) ? lastSettings : {}), ...clone(obj) };
      await run(() => col.doc(SETTINGS_ID).set(next));
      lastSettings = next; // schnelle Folge-Änderung baut auf diesem Stand auf
    },
    setRecs: (data) => run(() => col.doc(RECS_ID).set(clone(data))),
    setRaw: (id, data) => run(() => col.doc(id).set(clone(data))),
  };
}

let store = null;
const write = (id, fn) => enqueue(id, fn).catch((e) => { reportWriteError(e); throw e; });
function reportWriteError(e) {
  const c = e?.code;
  if (c === 'quota_exceeded') toast('Speicher ist voll – bitte alte Einträge löschen.');
  else if (c === 'invalid_argument') toast('Konnte nicht speichern (keine Schreibrechte oder Eintrag fehlt).');
  else if (c === 'revoked' || c === 'not_granted') toast('Kein Zugriff mehr auf den Online-Speicher.');
  else toast('Speichern fehlgeschlagen – bitte nochmal versuchen.');
}

function onData(map, settings, meta, bk, rec) {
  if (meta.loaded) dataLoaded = true;
  // geänderte Einträge übernehmen
  for (const id of [...items.keys()]) if (!map.has(id)) { items.delete(id); raws.delete(id); rawSig.delete(id); }
  for (const [id, d] of map) {
    if (id.startsWith('_')) continue;
    const sig = JSON.stringify(d);
    if (rawSig.get(id) === sig) continue;
    rawSig.set(id, sig);
    raws.set(id, d);
    items.set(id, normEntry(d));
  }
  if (bk) { backups.clear(); for (const [id, d] of bk) if (isObj(d)) backups.set(id, d); }
  if (Array.isArray(settings?.kategorien)) {
    kategorien = settings.kategorien.filter(isObj).map(k => ({ id: str(k.id, 40), name: str(k.name, 40) })).filter(k => k.id && k.name);
  } else if (meta.loaded) kategorien = [];
  const strList = (v, max, n) => (Array.isArray(v) ? v : []).map(x => str(x, max)).filter(Boolean).slice(0, n);
  if (settings && Array.isArray(settings.anbieter)) meineAnbieter = [...new Set(strList(settings.anbieter, 60, 40))];
  else if (meta.loaded) meineAnbieter = [];
  if (settings && Array.isArray(settings.ausgeblendet)) ausgeblendet = strList(settings.ausgeblendet, 160, 500);
  else if (meta.loaded) ausgeblendet = [];
  if (rec !== undefined && (rec || meta.loaded)) recs = normRecs(rec);
  if (meta.loaded) settingsLoaded = true;
  if (view.rubrik.startsWith('k:') && settingsLoaded && !kategorien.some(k => 'k:' + k.id === view.rubrik)) view.rubrik = 'alle';
  render();
  if ($('menu').open) { renderKats(); renderBackups(); renderAnbieterSettings(); }
  if (view.tab === 'fuer') renderFuer();
  if (meta.loaded && store?.kind === 'online') { saveLocalBackup(); autoBackup(); }
}

function setWhere(kind, text) {
  const w = $('where');
  w.dataset.kind = kind;
  w.textContent = text;
}
function showNotice(text) { const n = $('notice'); n.textContent = text || ''; n.hidden = !text; }

function startLocal(reason) {
  store = makeLocalStore(onData);
  setWhere('lokal', 'Nur auf diesem Gerät');
  $('mn-where').textContent = reason || 'Deine Liste liegt nur im Browser dieses Geräts. Mit Export/Import kannst du sie auf ein anderes Gerät oder in den Online-Speicher bringen.';
}
function startOnline(db) {
  items.clear(); raws.clear(); rawSig.clear(); kategorien = []; meineAnbieter = []; ausgeblendet = []; recs = null; settingsLoaded = false; dataLoaded = false;
  render();
  store = makeOnlineStore(db, onData, (p, err) => {
    if (p === 'timeout') showNotice(items.size ? 'Online-Speicher antwortet gerade nicht – die Liste ist eventuell nicht aktuell.' : 'Online-Speicher antwortet gerade nicht. Deine Einträge erscheinen, sobald er erreichbar ist.');
    else if (p === 'error') { showNotice('Online-Speicher ist nicht verfügbar. Änderungen können gerade nicht gespeichert werden.'); console.warn('db', err?.code); }
    else showNotice('');
  });
  setWhere('online', 'Online gespeichert');
  $('mn-where').textContent = 'Deine Liste ist online gespeichert und auf allen Geräten gleich, auf denen du diese Seite öffnest.';
  updateMigrate();
}
function updateMigrate() {
  const b = $('mn-migrate');
  const loc = store?.kind === 'online' ? readLocal() : null;
  const n = loc ? Object.keys(loc.eintraege).length : 0;
  b.hidden = !n;
  b.textContent = `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} von diesem Gerät online übernehmen`;
}

const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('__timeout'), ms))]);
const use = (name) => (window.claude?.use ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));

async function initStore() {
  if (!window.claude?.use) return startLocal();
  setWhere('verbinde', 'Verbinde …');
  const dbP = use('db');
  const db = await withTimeout(dbP, LOAD_TIMEOUT);
  if (db === '__timeout') {
    startLocal('Der Online-Speicher hat nicht geantwortet. Bis er erreichbar ist, wird nur auf diesem Gerät gespeichert.');
    toast('Online-Speicher antwortet nicht – speichere vorerst nur auf diesem Gerät.');
    dbP.then(late => { if (late) { startOnline(late); toast('Online-Speicher verbunden.'); } });
    return;
  }
  if (!db) return startLocal();
  startOnline(db);
}

// ---------- Internet-Infos (claude.use("sample")) ----------
const ai = { sample: null, ok: false, pauseUntil: 0, stopAll: false, running: false };
async function initSample() {
  const s = await use('sample');
  if (!s) return;
  let lim = null;
  try { lim = await s.limits?.(); } catch { lim = null; }
  if (!lim?.webSearch) return;
  ai.sample = s; ai.ok = true;
  render();
  $('mn-web-sec').hidden = false;
  $('f-web-wrap').hidden = !editing || !!editing.id;
}

const SCHEMA = `{
  "gefunden": true,
  "originaltitel": "Originaltitel oder null",
  "jahr": 2017,
  "status": "abgeschlossen",
  "startJahr": 2017,
  "endJahr": 2020,
  "beschreibung": "1–2 Sätze auf Deutsch oder null",
  "staffeln": 4,
  "folgen": 26,
  "streaming": [ { "anbieter": "Netflix", "art": "Abo" } ],
  "neueStaffel": { "angekuendigt": true, "staffel": 5, "datum": "2027-03-01", "zeitraum": "Frühjahr 2027", "anbieter": "Netflix" },
  "termine": [ { "datum": "2027-03-01", "anbieter": "Netflix", "staffel": 5, "folge": 1, "titel": null, "art": "staffelstart" } ],
  "hinweis": "kurzer Hinweis oder null",
  "quellen": [ { "titel": "Seitentitel", "url": "https://…" } ]
}`;

function buildPrompt(e) {
  const art = artName(e.art);
  const j = displayInfo(e)?.info;
  const jahr = j?.jahr || j?.startJahr ? `\nJahr: ${j.jahr || j.startJahr}` : '';
  const serie = e.art !== 'film';
  return `Du recherchierst im Web aktuelle Infos zu einem Titel, mit Fokus auf STREAMING in DEUTSCHLAND (kein lineares Fernsehen). Heute ist ${todayIso()}.

Titel: ${JSON.stringify(e.titel)}
Art: ${art}${jahr}

Finde heraus:
1. Wo ist der Titel in Deutschland streambar (z. B. Netflix, Prime Video, Disney+, RTL+, Joyn, ARD Mediathek, ZDFmediathek, WOW, HBO Max, Apple TV+, Paramount+) und wie: "Abo", "Kauf", "Leihe" oder "kostenlos"? → "streaming"
2. Kommende Veröffentlichungen bei einem Streamingdienst in Deutschland, nur ab heute: Starttermin einer neuen Staffel und – falls bekannt – Erscheinungstermine kommender Folgen (Staffel, Folge, Folgentitel, Anbieter). Höchstens 20 Termine. → "termine" ("art": "folge", "staffelstart", "staffelfinale" oder "film")
${serie ? '3. Wie viele Staffeln gibt es (und Folgen insgesamt, falls leicht zu finden)? Ist eine neue Staffel angekündigt (Staffelnummer, Starttermin oder Zeitraum, Anbieter)? → "staffeln", "folgen", "neueStaffel"\n' : '3. Erscheinungsjahr des Films; falls er demnächst bei einem Streamingdienst startet, als Termin mit "art": "film". "staffeln", "folgen" und "neueStaffel" sind bei Filmen null.\n'}4. Fernsehtermine interessieren NICHT. 5. Originaltitel, Erscheinungsjahr, kurze Beschreibung (1–2 Sätze, Deutsch).
${serie ? '6. Stand der Serie: "abgeschlossen" (regulär beendet), "laufend" (läuft noch oder weitere Staffel bestätigt) oder "abgesetzt" (vorzeitig eingestellt); Jahr der ersten und der letzten Folge. → "status", "startJahr", "endJahr" ("endJahr": null, solange sie läuft)\n' : '6. "status", "startJahr" und "endJahr" sind bei Filmen null.\n'}
Antworte NUR mit einem einzigen JSON-Objekt genau nach diesem Schema, ohne Text davor oder danach und ohne Markdown:
${SCHEMA}

Regeln:
- Wenn unbekannt: null (bei Listen []), nichts erfinden, nicht raten.
- Datumsangaben immer als "JJJJ-MM-TT" oder null. Nur ein Monat/Zeitraum bekannt: "datum": null und Zeitraum als Text in "zeitraum".
- "status" ist genau "abgeschlossen", "laufend", "abgesetzt" oder null; Jahre als Zahl (z. B. 2019) oder null.
- "neueStaffel" ist null und "termine" ist [], wenn nichts Belastbares gefunden wurde. Termine nie erfinden oder schätzen.
- "gefunden": false, wenn du den Titel nicht eindeutig zuordnen kannst; nenne dann in "hinweis", was unklar ist.
- Alle Texte auf Deutsch. "quellen": die Seiten (nur https-URLs), auf die du dich stützt.`;
}

// Antwort robust lesen: Code-Zäune entfernen, erstes {...} herausschneiden, Typen prüfen
function parseAnswer(text, sources) {
  if (typeof text !== 'string') return null;
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let obj;
  try { obj = JSON.parse(t.slice(a, b + 1)); } catch { return null; }
  if (!isObj(obj)) return null;
  const extra = (Array.isArray(sources) ? sources : []).filter(isObj).map(s => ({ url: s.url, titel: s.title }));
  obj.quellen = [...(Array.isArray(obj.quellen) ? obj.quellen : []), ...extra];
  return normInfo(obj);
}

async function lookup(id, { quiet = false, entry = null } = {}) {
  // entry: frisch angelegter Titel, der evtl. noch nicht im Snapshot angekommen ist
  const e = items.get(id) || (entry && normEntry(entry));
  if (!e || !ai.ok || busy.has(id)) return 'skip';
  if (Date.now() < ai.pauseUntil) { toast('Zu viele Anfragen – bitte in einer Minute nochmal versuchen.'); return 'rate'; }
  busy.add(id); patchCard(id);
  try {
    const res = await ai.sample(buildPrompt(e), { webSearch: true, modelTier: 'default' });
    const info = parseAnswer(res?.text, res?.sources);
    if (!info) { toast(`„${e.titel}“: Antwort war nicht lesbar – bitte später nochmal versuchen.`); return 'parse'; }
    // Feldweise zusammenführen: was die Suche nicht weiß (null/leer), bleibt wie es war.
    const merged = mergeInfo(items.get(id)?.info ?? e.info, info);
    // Nur die Info-Felder ändern – Notizen, Bewertung und Status bleiben unberührt.
    await write(id, () => store.update(id, keepExtras(id, { info: merged, infoStand: new Date().toISOString(), infoQuelle: 'web' })));
    if (!quiet) toast(info.gefunden ? `„${e.titel}“ aktualisiert.` : `„${e.titel}“: nicht eindeutig gefunden.`);
    return 'ok';
  } catch (err) {
    const c = err?.code;
    if (c === 'not_granted' || c === 'capability_disabled' || c === 'capability_removed') {
      ai.ok = false; $('mn-web-sec').hidden = true; $('f-web-wrap').hidden = true;
      toast('Infos aus dem Internet sind hier nicht verfügbar.');
      render();
      return 'off';
    }
    if (c === 'rate_limited') { ai.pauseUntil = Date.now() + 60000; toast('Zu viele Anfragen – bitte in einer Minute nochmal versuchen.'); return 'rate'; }
    if (c) toast(`„${e.titel}“: Abruf fehlgeschlagen.`);
    return 'error';
  } finally { busy.delete(id); patchCard(id); }
}

function mergeInfo(old, neu) {
  if (!old) return neu;
  const out = { ...old };
  for (const [k, v] of Object.entries(neu)) {
    if (v == null || (Array.isArray(v) && !v.length)) continue;
    out[k] = v;
  }
  out.gefunden = neu.gefunden;
  // Läuft laut Suche wieder/noch: altes Endjahr passt nicht mehr
  if (neu.status && neu.status === 'laufend') out.endJahr = neu.endJahr;
  return normInfo(out);
}

async function lookupAll() {
  if (ai.running || !ai.ok) return;
  const ids = [...items.keys()];
  if (!ids.length) return toast('Noch keine Einträge.');
  if (!await confirmBox(`Infos für alle ${ids.length} Titel aus dem Internet holen? Das dauert etwas (ein Titel nach dem anderen).`, 'Alle aktualisieren')) return;
  ai.running = true; ai.stopAll = false;
  $('mn-all').disabled = true; $('mn-stop').hidden = false;
  const prog = $('mn-progress');
  let ok = 0, done = 0;
  for (const id of ids) {
    if (ai.stopAll) break;
    prog.textContent = `Aktualisiere ${done + 1} von ${ids.length} …`;
    const r = await lookup(id, { quiet: true });
    done++;
    if (r === 'ok') ok++;
    if (r === 'rate' || r === 'off') break;
  }
  prog.textContent = `${ok} von ${ids.length} aktualisiert${ai.stopAll ? ' (abgebrochen)' : ''}.`;
  ai.running = false; $('mn-all').disabled = false; $('mn-stop').hidden = true;
}

// ---------- Filtern & Sortieren ----------
function matches(e) {
  if (view.rubrik === 'alle') { /* alle */ }
  else if (view.rubrik.startsWith('k:')) { if (e.liste !== view.rubrik.slice(2)) return false; }
  else if (e.art !== view.rubrik) return false;
  if (view.status !== 'alle' && e.status !== view.status) return false;
  if (view.anbieter !== 'alle' && !(displayInfo(e)?.info?.streaming || []).some(s => shortAnbieter(s.anbieter) === view.anbieter)) return false;
  if (view.meine && !beiMir(displayInfo(e)?.info?.streaming)) return false;
  const q = view.q.trim().toLowerCase();
  if (q) {
    const kat = kategorien.find(k => k.id === e.liste)?.name || '';
    const hay = [e.titel, e.notizen, e.tags.join(' '), e.info?.originaltitel || '', kat].join('\n').toLowerCase();
    if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
  }
  return true;
}
function sorted(list) {
  const byTitle = (a, b) => collator.compare(a[1].titel, b[1].titel);
  const s = view.sort;
  return list.sort((a, b) => {
    if (s === 'titel') return byTitle(a, b);
    if (s === 'bewertung') return (b[1].bewertung - a[1].bewertung) || byTitle(a, b);
    if (s === 'status') return (STATUS.findIndex(x => x.id === a[1].status) - STATUS.findIndex(x => x.id === b[1].status)) || byTitle(a, b);
    if (s === 'naechste') {
      const da = nextDate(a[1]), db = nextDate(b[1]);
      const ua = upcoming(a[1]).length > 0, ub = upcoming(b[1]).length > 0;
      if (da && db) return da < db ? -1 : da > db ? 1 : byTitle(a, b);
      if (da || db) return da ? -1 : 1;
      if (ua !== ub) return ua ? -1 : 1;
      return byTitle(a, b);
    }
    return (b[1].hinzugefuegt || '').localeCompare(a[1].hinzugefuegt || '') || byTitle(a, b);
  });
}

// ---------- Darstellung ----------
const cards = new Map(); // id -> { el, sig }

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function chevron() { return h('span', { class: 'c-chev', 'aria-hidden': 'true' }); }
function badge(text, cls) { return h('span', { class: 'bd ' + (cls || ''), text }); }
function smallStars(n) {
  return h('span', { class: 'm-stars', role: 'img', 'aria-label': `${n} von 5 Sternen` },
    '★'.repeat(n), h('i', { text: '★'.repeat(5 - n) }));
}
// Anbieter kurz: "Netflix · Prime (Kauf)" – "Abo" wird weggelassen
const shortAnbieter = (a) => a.replace(/^Amazon\s+/i, '').replace(/^Prime Video$/i, 'Prime').replace(/\s+(Mediathek)$/i, '');
const anbieterKurz = (s) => shortAnbieter(s.anbieter) + (s.art && !/^abo/i.test(s.art) ? ` (${s.art})` : '');
// kleine Markierung für den nächsten Termin
function upLabel(u) {
  const d = u.datum ? ' · ' + fmtDate(u.datum).slice(0, 6) : '';
  if (u.kind === 'staffel') return (u.staffel ? `St. ${u.staffel}` : 'Neue St.') + (d || ' bald');
  return terminKurz(u.t) + d;
}

function metaLine(e, d) {
  const i = d?.info, out = [h('span', { class: 'm-art art-' + e.art, text: artName(e.art) })];
  if (e.art === 'film') { if (i?.jahr) out.push(h('span', { text: String(i.jahr) })); }
  else if (i?.staffeln != null) out.push(h('span', { text: staffelnText(i.staffeln) }));
  const st = e.art !== 'film' && SERIEN_STATUS.find(x => x.id === i?.status);
  if (st) out.push(h('span', { class: 'm-st m-' + st.id, text: st.name }));
  if (e.bewertung) out.push(smallStars(e.bewertung));
  const u = upcoming(e)[0];
  if (u) out.push(h('span', { class: 'm-up ' + u.kind, title: 'Demnächst', text: upLabel(u) }));
  return out;
}

function kvList(rows) {
  const dl = h('dl', { class: 'kvs' });
  for (const [k, v] of rows) if (v) dl.append(h('div', { class: 'kv' }, h('dt', { text: k }), h('dd', null, v)));
  return dl.childElementCount ? dl : null;
}
function hinweisEl(text) {
  const p = h('p', { class: 'hint clamp', text });
  if (text.length < 110) return p;
  const b = h('button', { type: 'button', class: 'linkbtn', 'aria-expanded': 'false', text: 'Mehr' });
  b.addEventListener('click', () => {
    const on = p.classList.toggle('clamp');
    b.textContent = on ? 'Mehr' : 'Weniger'; b.setAttribute('aria-expanded', String(!on));
  });
  return h('div', { class: 'hinweis' }, p, b);
}
function quellenEl(id, q) {
  if (!q.length) return null;
  const det = h('details', { class: 'src', open: openSrc.has(id) || null },
    h('summary', { text: `Quellen (${q.length})` }),
    h('ul', null, q.map(s => {
      let host = s.url; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch { /* bleibt */ }
      return h('li', null, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.url }, h('b', { text: host }), s.titel ? ' · ' + s.titel : ''));
    })));
  det.addEventListener('toggle', () => { det.open ? openSrc.add(id) : openSrc.delete(id); });
  return det;
}

function detailsContent(id, e, d) {
  const i = d?.info, out = [];
  const film = e.art === 'film';
  if (i && !i.gefunden) out.push(h('p', { class: 'hint warn', text: 'Nicht eindeutig gefunden.' }));
  if (i?.beschreibung) out.push(h('p', { class: 'desc', text: i.beschreibung }));
  if (i) {
    const st = SERIEN_STATUS.find(x => x.id === i.status);
    const termine = (i.termine || []).filter(t => t.datum >= todayIso()).slice(0, 5);
    out.push(kvList([
      ['Stand', !film && st ? st.name : ''],
      ['Jahre', film ? (i.jahr ? String(i.jahr) : '') : jahreText(i)],
      ['Umfang', film ? '' : [i.staffeln != null ? staffelnText(i.staffeln) : '', i.folgen != null ? `${i.folgen} Folgen` : ''].filter(Boolean).join(', ')],
      ['Original', i.originaltitel || ''],
      ['Sender', i.sender || ''],
      ['Streaming', i.streaming.length ? h('span', { class: 'svc' }, i.streaming.map(s => h('span', { class: 'bd svc-b' + (inklusive(s) ? ' own' : ''), title: inklusive(s) ? 'in deinem Abo' : null, text: (inklusive(s) ? '✓ ' : '') + (s.art ? `${s.anbieter} · ${s.art}` : s.anbieter) })),
        beiMir(i.streaming) ? h('small', { class: 'own-t', text: '✓ in deinem Abo' }) : null)
        : (i.gefunden && e.infoQuelle === 'web' ? 'nichts gefunden' : '')],
      ['Neue Staffel', film ? '' : neueStaffelText(i).replace(/^Neue Staffel angekündigt:?\s*/, 'angekündigt ').trim()],
      ['Termine', termine.length ? h('ul', { class: 'terms' }, termine.map(t => h('li', null,
        h('b', { text: fmtDate(t.datum).slice(0, 6) }), ` ${relDays(t.datum)} · ${terminText(t)}${t.anbieter ? ' · ' + t.anbieter : ''}`))) : ''],
    ]));
    if (i.hinweis) out.push(hinweisEl(i.hinweis));
  }
  // Meine Angaben
  const kat = kategorien.find(k => k.id === e.liste);
  const mine = [e.gesehenWann ? `gesehen ${e.gesehenWann}` : '', !film && e.staffelnGesehen ? `Staffel ${e.staffelnGesehen}` : ''].filter(Boolean).join(' · ');
  out.push(h('div', { class: 'mine' },
    h('div', { class: 'bds' }, badge(statusName(e.status), 'st st-' + e.status), kat ? badge(kat.name, 'kat') : null,
      e.bewertung ? null : badge('nicht bewertet', '')),
    mine ? h('p', { class: 'meta', text: mine }) : null,
    e.notizen ? h('p', { class: 'notes', text: e.notizen }) : null,
    e.tags.length ? h('p', { class: 'tags' }, e.tags.map(t => h('span', { class: 'tag', text: '#' + t }))) : null));
  if (i) out.push(quellenEl(id, i.quellen));
  if (d) out.push(h('p', { class: 'src-q', text: 'Infos: ' + quelleText(d, e.infoStand) }));
  const isBusy = busy.has(id);
  out.push(h('div', { class: 'c-acts' },
    h('button', { type: 'button', class: 'btn sm', 'data-act': 'edit' }, 'Bearbeiten'),
    ai.ok ? h('button', { type: 'button', class: 'btn sm', 'data-act': 'web', disabled: isBusy || null, 'aria-busy': isBusy ? 'true' : null },
      isBusy ? 'Suche …' : (e.infoStand && e.infoQuelle === 'web' ? '↻ Infos aktualisieren' : '↻ Infos holen')) : null,
    d?.kat ? h('button', { type: 'button', class: 'btn sm', 'data-act': 'kat', title: `Infos aus dem eingebauten Katalog speichern (Stand ${KATALOG_STAND})` }, 'Katalog-Infos übernehmen') : null));
  return out;
}

function cardEl(id, e) {
  const d = displayInfo(e);
  const open = openId === id;
  const svc = d?.info?.streaming || [];
  const li = h('li', { class: 'card' + (open ? ' open' : '') + (upcoming(e).length ? ' has-up' : ''), 'data-id': id, 'data-status': e.status },
    h('h3', { class: 'c-h' }, h('button', { type: 'button', class: 'c-row', id: 'ct-' + id, 'aria-expanded': String(open), 'aria-controls': 'det-' + id },
      h('span', { class: 'c-title', text: e.titel }),
      h('span', { class: 'c-meta' }, metaLine(e, d)),
      svc.length ? h('span', { class: 'c-svc' }, anbieterSpans(svc)) : null,
      chevron())),
    h('div', { class: 'c-det', id: 'det-' + id, role: 'region', 'aria-labelledby': 'ct-' + id },
      h('div', { class: 'c-in' }, ...detailsContent(id, e, d))));
  return li;
}
const cardSig = (id, e) => JSON.stringify([e, busy.has(id), ai.ok, kategorien.find(k => k.id === e.liste)?.name || '', todayIso(), meineAnbieter]);

function patchCard(id) {
  const c = cards.get(id), e = items.get(id);
  if (!c || !e) return;
  const sig = cardSig(id, e);
  if (sig === c.sig) return;
  const el = cardEl(id, e);
  const f = document.activeElement;
  const sel = c.el.contains(f) ? (f.dataset.act ? `[data-act="${f.dataset.act}"]` : f.classList.contains('c-row') ? '.c-row' : null) : null;
  c.el.replaceWith(el); c.el = el; c.sig = sig;
  if (sel) el.querySelector(sel)?.focus({ preventScroll: true });
}

// Auf- und Zuklappen: immer nur ein Eintrag offen
function setOpen(id, on, instant = false) {
  const el = cards.get(id)?.el; if (!el) return;
  if (instant) el.classList.add('no-anim');
  el.classList.toggle('open', on);
  el.querySelector('.c-row')?.setAttribute('aria-expanded', String(on));
  if (instant) { void el.offsetHeight; requestAnimationFrame(() => el.classList.remove('no-anim')); }
}
function toggleCard(id, force) {
  const want = force ?? openId !== id;
  const prev = openId;
  if (prev && prev !== id && cards.get(prev)) {
    // Ein offener Eintrag darüber klappt sofort zu, damit der angetippte nicht wegrutscht
    const el = cards.get(id)?.el, pe = cards.get(prev).el;
    const above = el && pe.getBoundingClientRect().top < el.getBoundingClientRect().top;
    const before = el?.getBoundingClientRect().top;
    setOpen(prev, false, above);
    if (above && el) window.scrollBy(0, el.getBoundingClientRect().top - before);
  }
  openId = want ? id : null;
  setOpen(id, want);
}

function render() {
  renderChips();
  renderTabs();
  const all = [...items.entries()];
  const shown = sorted(all.filter(([, e]) => matches(e)));
  const list = $('list');
  const keep = new Set(shown.map(([id]) => id));
  for (const [id, c] of cards) if (!keep.has(id)) { c.el.remove(); cards.delete(id); }
  let prev = null;
  for (const [id, e] of shown) {
    let c = cards.get(id);
    if (c) patchCard(id);
    else { c = { el: cardEl(id, e), sig: cardSig(id, e) }; cards.set(id, c); }
    const want = prev ? prev.nextSibling : list.firstChild;
    if (want !== c.el) list.insertBefore(c.el, want);
    prev = c.el;
  }
  // Zusammenfassung / Leerzustand
  const sortName = SORTS.find(s => s.id === view.sort)?.name || '';
  $('summary').textContent = all.length ? `${shown.length} von ${all.length} · ${sortName}` : '';
  const empty = $('empty');
  empty.replaceChildren();
  if (!all.length) {
    if (store?.kind === 'online' && !dataLoaded) empty.append(h('p', { text: 'Lade deine Liste …' }));
    else empty.append(h('p', null, h('b', { text: 'Noch nichts eingetragen.' })),
      h('p', { text: 'Tippe unten auf „Neu“ und gib einen Titel ein – Serie, Film oder Reality.' }));
  } else if (!shown.length) {
    empty.append(h('p', { text: 'Keine Treffer für diese Auswahl.' }),
      h('button', { type: 'button', class: 'btn', onclick: resetFilters }, 'Filter zurücksetzen'));
  }
  empty.hidden = !empty.childElementCount;
  renderSoon(all);
  if (view.tab === 'kalender') renderCal();
  if (!$('empty').hidden && view.tab !== 'liste') $('empty').hidden = true;
  const nf = (view.status !== 'alle' ? 1 : 0) + (view.anbieter !== 'alle' ? 1 : 0) + (view.meine ? 1 : 0);
  $('filter-n').hidden = !nf; $('filter-n').textContent = nf ? String(nf) : '';
}

function renderChips() {
  const box = $('chips');
  const count = (pred) => [...items.values()].filter(pred).length;
  const defs = [{ id: 'alle', name: 'Alle', n: items.size },
    ...ARTEN.map(a => ({ id: a.id, name: a.plural, n: count(e => e.art === a.id) })),
    ...kategorien.map(k => ({ id: 'k:' + k.id, name: k.name, n: count(e => e.liste === k.id) }))];
  const sig = JSON.stringify([defs, view.rubrik]);
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.replaceChildren(...defs.map(d => h('button', {
    type: 'button', class: 'chip', role: 'tab', 'aria-selected': String(view.rubrik === d.id), 'data-rubrik': d.id,
  }, h('span', { text: d.name }), h('small', { text: String(d.n) }))),
  h('button', { type: 'button', class: 'chip add', 'data-act': 'kats', 'aria-label': 'Eigene Listen verwalten' }, '+ Liste'));
}

function renderSoon(all) {
  // je Titel nur der nächste Termin, als kleine Chips in einer Zeile
  const rows = [];
  for (const [id, e] of all) { const u = upcoming(e)[0]; if (u) rows.push({ id, e, u }); }
  rows.sort((a, b) => (a.u.datum || '9999') < (b.u.datum || '9999') ? -1 : (a.u.datum || '9999') > (b.u.datum || '9999') ? 1 : collator.compare(a.e.titel, b.e.titel));
  const sec = $('soon');
  sec.hidden = !rows.length || view.tab !== 'liste';
  const sig = JSON.stringify([rows.map(r => [r.id, r.e.titel, r.u]), todayIso()]);
  if (sec.dataset.sig === sig) return;
  sec.dataset.sig = sig;
  $('soon-list').replaceChildren(...rows.slice(0, 15).map(({ id, e, u }) => {
    const what = u.kind === 'staffel' ? (u.staffel ? `Staffel ${u.staffel}` : 'Neue Staffel') : terminKurz(u.t);
    return h('li', null, h('button', { type: 'button', class: 'soon-it ' + u.kind, 'data-goto': id, title: `${e.titel} · ${what}` },
      h('span', { class: 'when', text: u.datum ? fmtDate(u.datum).slice(0, 6) : (u.text || 'bald') }),
      h('b', { text: e.titel }), h('span', { class: 'what', text: what })));
  }));
}


// ---------- Kalender (Streaming-Termine der eigenen Einträge) ----------
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const PALETTE = ['#ff8fb0', '#4fd8ff', '#ffc65c', '#3edc97', '#b18cff', '#ff8a7a', '#9fe9ff', '#ffdc9a'];
const colorOf = (id) => { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[x % PALETTE.length]; };
const cal = { y: 0, m: 0, sel: '' };
const isoOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
function calEvents() {
  const ev = [], undated = [];
  for (const [id, e] of items) {
    for (const t of termineOf(e)) ev.push({ id, e, t });
    const ns = e.info?.neueStaffel;
    if (e.art !== 'film' && ns && !ns.datum && (ns.angekuendigt || ns.staffel)) undated.push({ id, e, ns });
  }
  ev.push(...recEvents());
  ev.sort((a, b) => a.t.datum < b.t.datum ? -1 : a.t.datum > b.t.datum ? 1 : collator.compare(a.e.titel, b.e.titel));
  undated.sort((a, b) => collator.compare(a.e.titel, b.e.titel));
  return { ev, undated };
}
function evItem({ id, e, t, rec: isRec, key }, withDate = false) {
  return h('li', null, h('button', { type: 'button', class: 'ev' + (isRec ? ' rec' : ''), 'data-goto': isRec ? null : id, 'data-recgo': isRec ? key : null },
    h('span', { class: 'ev-dot', style: `background:${colorOf(id)}` }),
    withDate ? h('span', { class: 'ev-when', text: `${WTAGE[(new Date(t.datum + 'T12:00:00').getDay() + 6) % 7]} ${fmtDate(t.datum).slice(0, 6)}` }) : null,
    h('span', { class: 'ev-tx' }, h('b', { text: e.titel }),
      h('small', { text: [isRec ? 'Vorschlag' : '', terminText(t), t.anbieter].filter(Boolean).join(' · ') }))));
}
function renderCal() {
  const box = $('cal');
  const today = todayIso();
  if (!cal.y) { const d = new Date(); cal.y = d.getFullYear(); cal.m = d.getMonth(); }
  const { ev, undated } = calEvents();
  const byDay = new Map();
  for (const x of ev) { if (!byDay.has(x.t.datum)) byDay.set(x.t.datum, []); byDay.get(x.t.datum).push(x); }
  const sig = JSON.stringify([ev.map(x => [x.id, x.e.titel, x.t]), undated.map(x => [x.id, x.ns]), cal, today, view.calVorschlag, !!recs]);
  $('cal-rec-wrap').hidden = !recs?.neuerscheinungen.some(r => r.erscheint);
  $('cal-rec').checked = !!view.calVorschlag;
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  $('cal-title').textContent = `${MONATE[cal.m]} ${cal.y}`;
  // Raster Mo–So
  const first = new Date(cal.y, cal.m, 1), days = new Date(cal.y, cal.m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells = WTAGE.map(w => h('span', { class: 'cal-wd', 'aria-hidden': 'true', text: w }));
  for (let i = 0; i < lead; i++) cells.push(h('span', { class: 'cal-pad' }));
  for (let d = 1; d <= days; d++) {
    const iso = isoOf(cal.y, cal.m, d), list = byDay.get(iso) || [];
    const ids = [...new Set(list.map(x => x.id))];
    cells.push(h('button', {
      type: 'button', class: 'cal-d' + (iso === today ? ' today' : '') + (iso === cal.sel ? ' sel' : '') + (list.length ? ' has' : '') + (iso < today ? ' past' : ''),
      'data-day': iso, 'aria-pressed': String(iso === cal.sel),
      'aria-label': `${d}. ${MONATE[cal.m]}${list.length ? `, ${list.length} ${list.length === 1 ? 'Termin' : 'Termine'}` : ''}`,
    }, h('span', { class: 'n', text: String(d) }),
    ids.length ? h('span', { class: 'dots', 'aria-hidden': 'true' }, ids.slice(0, 3).map(id => h('i', { class: id.startsWith('rec:') ? 'rec' : null, style: `${id.startsWith('rec:') ? 'border-color' : 'background'}:${colorOf(id)}` })), ids.length > 3 ? h('b', { text: '+' }) : null) : null));
  }
  $('cal-grid').replaceChildren(...cells);
  // gewählter Tag
  const dayBox = $('cal-day');
  if (cal.sel) {
    const list = byDay.get(cal.sel) || [];
    const d = new Date(cal.sel + 'T12:00:00');
    dayBox.replaceChildren(h('h3', { text: `${WTAGE[(d.getDay() + 6) % 7]}, ${fmtDate(cal.sel)} · ${relDays(cal.sel)}` }),
      list.length ? h('ul', { class: 'evs' }, list.map(x => evItem(x))) : h('p', { class: 'hint', text: 'An diesem Tag ist nichts geplant.' }));
    dayBox.hidden = false;
  } else dayBox.hidden = true;
  // Agenda: nächste 60 Tage
  const end = (() => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() + 60); return d.toISOString().slice(0, 10); })();
  const ag = ev.filter(x => x.t.datum >= today && x.t.datum <= end);
  $('cal-agenda').replaceChildren(h('h3', { text: 'Nächste 60 Tage' }),
    ag.length ? h('ul', { class: 'evs' }, ag.map(x => evItem(x, true))) : h('p', { class: 'hint', text: 'In den nächsten 60 Tagen ist nichts bekannt.' }));
  const un = $('cal-undated');
  un.hidden = !undated.length;
  un.replaceChildren(h('h3', { text: 'Ohne genaues Datum' }), h('ul', { class: 'evs' }, undated.map(({ id, e, ns }) =>
    h('li', null, h('button', { type: 'button', class: 'ev', 'data-goto': id }, h('span', { class: 'ev-dot', style: `background:${colorOf(id)}` }),
      h('span', { class: 'ev-tx' }, h('b', { text: e.titel }), h('small', { text: [ns.staffel ? `Staffel ${ns.staffel}` : 'Neue Staffel', ns.zeitraum || 'angekündigt', ns.anbieter].filter(Boolean).join(' · ') })))))));
  $('cal-empty').hidden = ev.length > 0 || undated.length > 0;
  $('cal-ics').hidden = !ev.some(x => !x.rec && x.t.datum >= today);
}
function calMove(delta) {
  if (delta === 0) { const d = new Date(); cal.y = d.getFullYear(); cal.m = d.getMonth(); cal.sel = todayIso(); }
  else { const d = new Date(cal.y, cal.m + delta, 1); cal.y = d.getFullYear(); cal.m = d.getMonth(); }
  renderCal();
}
// .ics-Datei mit allen kommenden Terminen (ganztägig)
function exportIcs() {
  const today = todayIso();
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
  const ymd = (iso) => iso.replace(/-/g, '');
  const next = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + 1); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Serien und Filme//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Serien & Filme'];
  let n = 0;
  for (const { id, e, t, rec: isRec } of calEvents().ev) {
    if (t.datum < today || isRec) continue;
    lines.push('BEGIN:VEVENT', `UID:${id}-${ymd(t.datum)}-${t.art}-${t.staffel ?? ''}-${t.folge ?? ''}@medien`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(t.datum)}`, `DTEND;VALUE=DATE:${next(t.datum)}`,
      `SUMMARY:${esc(`${e.titel} – ${terminText(t)}${t.anbieter ? ` (${t.anbieter})` : ''}`)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    n++;
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `serien-termine-${today}.ics` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`${n} Termine als Kalender-Datei gespeichert.`);
}
function renderTabs() {
  const kal = view.tab === 'kalender';
  for (const b of document.querySelectorAll('#tabs .tab')) b.setAttribute('aria-selected', String(b.dataset.tab === view.tab));
  const fu = view.tab === 'fuer';
  $('cal').hidden = !kal; $('fuer').hidden = !fu;
  $('list').hidden = kal || fu; $('summary').hidden = kal || fu;
  document.body.classList.toggle('tab-kal', kal || fu);
  if (fu) renderFuer();
}
function goto(id) {
  if (view.tab !== 'liste') { view.tab = 'liste'; saveView(); }
  if (!matches(items.get(id) || {}) || !cards.get(id)) { view.rubrik = 'alle'; view.status = 'alle'; view.anbieter = 'alle'; view.meine = false; view.q = ''; $('q').value = ''; }
  render();
  const el = cards.get(id)?.el;
  if (!el) return;
  toggleCard(id, true);
  el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}

// ---------- Sicherungen ----------
// Vergleich ohne Quellen/Hinweis (die fehlen in großen Sicherungen absichtlich)
const coreOf = (e) => JSON.stringify({ ...e, info: e.info ? { ...e.info, quellen: null, hinweis: null } : null });
const sameEntry = (a, b) => coreOf(a) === coreOf(b);
const localDay = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function whenText(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const day = localDay(iso), r = relDays(day);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return (r === 'heute' || r === 'gestern' ? r : fmtDate(day)) + ' ' + hm;
}
function backupList() {
  return [...backups.entries()].filter(([id]) => new RegExp('^' + BACKUP_PREFIX + '\\d+$').test(id)).map(([id, d]) => ({
    id, erstellt: str(d.erstellt, 40), anzahl: intOrNull(d.anzahl, 0, 1e6) ?? 0, teile: intOrNull(d.teile, 1, 100) ?? 1, ohneQuellen: d.ohneQuellen === true,
  })).filter(b => b.erstellt && !isNaN(new Date(b.erstellt))).sort((a, b) => b.erstellt.localeCompare(a.erstellt));
}
function backupDocs(entries) {
  const erstellt = new Date().toISOString();
  const size = (x) => JSON.stringify(x).length;
  let list = entries.map(([id, d]) => ({ ...clone(d), id }));
  let ohneQuellen = false;
  if (size(list) > BACKUP_MAX) {
    ohneQuellen = true;
    list = list.map(e => { if (!isObj(e.info)) return e; const { quellen: _q, hinweis: _h, ...info } = e.info; return { ...e, info }; });
  }
  const chunks = []; let cur = [], curSize = 0;
  for (const e of list) {
    const s = size(e) + 1;
    if (cur.length && curSize + s > BACKUP_MAX) { chunks.push(cur); cur = []; curSize = 0; }
    cur.push(e); curSize += s;
  }
  chunks.push(cur);
  return chunks.map((c, i) => i ? { erstellt, teil: i + 1, eintraege: c }
    : { v: SCHEMA_V, erstellt, anzahl: list.length, teile: chunks.length, ohneQuellen, kategorien: clone(kategorien), eintraege: c });
}
let backupBusy = false, backupDay = '';
async function autoBackup() {
  if (store?.kind !== 'online' || !store.setRaw || !dataLoaded || backupBusy) return;
  const today = todayIso();
  if (backupDay === today) return;
  const list = backupList();
  if (list.some(b => localDay(b.erstellt) === today)) { backupDay = today; return; }
  const entries = [...raws.entries()];
  if (!entries.length) return; // leere Liste ersetzt nie eine Sicherung
  backupDay = today; backupBusy = true;
  try {
    const slots = Array.from({ length: BACKUP_SLOTS }, (_, i) => BACKUP_PREFIX + (i + 1));
    let slot = slots.find(s => !list.some(b => b.id === s));
    if (!slot) {
      // ältesten Platz nehmen – aber die einzige Sicherung mit den meisten Einträgen nie durch eine kleinere ersetzen
      const byAge = list.filter(b => slots.includes(b.id)).sort((a, b) => a.erstellt.localeCompare(b.erstellt));
      const max = Math.max(...byAge.map(b => b.anzahl));
      const keepBig = entries.length < max && byAge.filter(b => b.anzahl === max).length === 1;
      slot = (byAge.find(b => !(keepBig && b.anzahl === max)) || byAge[0]).id;
    }
    const docs = backupDocs(entries);
    // Teile zuerst, das Hauptdokument zuletzt: erst dann gilt die Sicherung
    for (let i = docs.length - 1; i >= 0; i--) await store.setRaw(i ? `${slot}_t${i + 1}` : slot, docs[i]);
  } catch (e) { console.warn('Sicherung nicht möglich:', e?.code || e?.message || e); }
  finally { backupBusy = false; }
}
let localBackupTimer = 0, localBackupFirst = true;
function saveLocalBackup() {
  clearTimeout(localBackupTimer);
  localBackupTimer = setTimeout(() => {
    localBackupFirst = false;
    if (store?.kind !== 'online' || !dataLoaded || !raws.size) return;
    const data = { format: 'medien-liste', version: 1, erstellt: new Date().toISOString(), anzahl: raws.size, kategorien, eintraege: [...raws].map(([id, d]) => ({ ...d, id })) };
    try { localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(data)); }
    catch {
      try {
        data.eintraege = data.eintraege.map(e => { if (!isObj(e.info)) return e; const { quellen: _q, hinweis: _h, ...info } = e.info; return { ...e, info }; });
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(data));
      } catch (e) { console.warn('Gerätekopie nicht möglich:', e?.name || e); }
    }
    if ($('menu').open) renderBackups();
  }, localBackupFirst ? 0 : 1500);
}
function readLocalBackup() {
  try { const o = JSON.parse(localStorage.getItem(LOCAL_BACKUP_KEY)); return isObj(o) && Array.isArray(o.eintraege) ? o : null; } catch { return null; }
}
function backupEntries(id) {
  const main = backups.get(id);
  if (!main) return null;
  const out = [...(Array.isArray(main.eintraege) ? main.eintraege : [])];
  const n = intOrNull(main.teile, 1, 100) ?? 1;
  for (let t = 2; t <= n; t++) {
    const p = backups.get(`${id}_t${t}`);
    if (!p || p.erstellt !== main.erstellt || !Array.isArray(p.eintraege)) return null;
    out.push(...p.eintraege);
  }
  return { eintraege: out, kategorien: main.kategorien };
}
async function restoreFrom(data, label) {
  if (!store) return;
  if (store.kind === 'online' && !dataLoaded) return toast('Liste wird noch geladen – bitte kurz warten.');
  if (!data) return toast('Diese Sicherung ist unvollständig und kann nicht genutzt werden.');
  const missing = [], changed = [];
  for (const raw of data.eintraege) {
    if (!isObj(raw) || typeof raw.id !== 'string' || !/^[A-Za-z0-9-][A-Za-z0-9_-]{0,59}$/.test(raw.id)) continue;
    const { id, ...fields } = raw;
    const cur = items.get(id);
    if (!cur) missing.push([id, fields]);
    else if (!sameEntry(cur, normEntry(fields))) changed.push([id, fields]);
  }
  // fehlende eigene Listen zurückholen
  const kats = (Array.isArray(data.kategorien) ? data.kategorien : []).filter(isObj).map(k => ({ id: str(k.id, 40), name: str(k.name, 40) })).filter(k => k.id && k.name && !kategorien.some(x => x.id === k.id));
  if (!missing.length && !changed.length && !kats.length) return toast('Deine Liste enthält schon alles aus dieser Sicherung.');
  let n = 0, m = 0;
  if (missing.length || kats.length) {
    if (!await confirmBox(`${missing.length} ${missing.length === 1 ? 'fehlender Eintrag' : 'fehlende Einträge'} aus der Sicherung (${label}) zurückholen? Vorhandene Einträge bleiben, wie sie sind.`, 'Wiederherstellen')) return;
    if (kats.length) await saveKats([...kategorien, ...kats]);
    for (const [id, d] of missing) {
      try { await write(id, () => store.set(id, { ...clone(d), v: Math.max(Number(d.v) || 0, SCHEMA_V) })); n++; } catch { break; }
    }
  }
  if (changed.length && await confirmBox(`${changed.length} ${changed.length === 1 ? 'Eintrag wurde' : 'Einträge wurden'} seit der Sicherung geändert. Auch ${changed.length === 1 ? 'diesen' : 'diese'} auf den Stand der Sicherung zurücksetzen? Einträge, die neuer als die Sicherung sind, werden nie gelöscht.`, 'Zurücksetzen', true)) {
    for (const [id, d] of changed) {
      try { await write(id, () => store.update(id, keepExtras(id, clone(d)))); m++; } catch { break; }
    }
  }
  toast(`${n} zurückgeholt${m ? `, ${m} zurückgesetzt` : ''}.`);
  renderBackups();
}
function renderBackups() {
  const ul = $('mn-bk'), list = backupList(), loc = readLocalBackup();
  const rows = list.map(b => h('li', { class: 'bk-row' },
    h('span', null, h('b', { text: whenText(b.erstellt) }), h('small', { text: ` · ${b.anzahl} ${b.anzahl === 1 ? 'Eintrag' : 'Einträge'}${b.ohneQuellen ? ' · ohne Quellen' : ''}` })),
    h('button', { type: 'button', class: 'btn sm', onclick: () => restoreFrom(backupEntries(b.id), whenText(b.erstellt)) }, 'Wiederherstellen')));
  if (loc) rows.push(h('li', { class: 'bk-row' },
    h('span', null, h('b', { text: 'Kopie auf diesem Gerät' }), h('small', { text: ` · ${whenText(loc.erstellt)} · ${loc.eintraege.length} Einträge` })),
    h('button', { type: 'button', class: 'btn sm', onclick: () => restoreFrom(loc, 'Gerät') }, 'Wiederherstellen')));
  ul.replaceChildren(...rows);
  ul.hidden = !rows.length;
  const last = list[0]?.erstellt || '';
  $('mn-bk-last').textContent = store?.kind === 'online'
    ? (last ? `Letzte Sicherung: ${whenText(last)}` : (dataLoaded ? 'Die erste Sicherung wird gleich angelegt.' : 'Lade …'))
    : 'Auf diesem Gerät gibt es keine automatische Sicherung – lade ab und zu eine Datei herunter.';
}


// ---------- Meine Streaming-Anbieter ----------
const ANBIETER = [
  { n: 'Netflix', a: ['netflix'] },
  { n: 'Prime Video', a: ['prime video', 'amazon prime video', 'amazon prime', 'prime', 'amazon'] },
  { n: 'Disney+', a: ['disney', 'disney plus'] },
  { n: 'HBO Max', a: ['hbo max', 'max', 'hbo'] },
  { n: 'WOW', a: ['wow', 'sky wow'] },
  { n: 'Sky', a: ['sky', 'sky go', 'sky q', 'sky x'] },
  { n: 'RTL+', a: ['rtl', 'rtl plus', 'rtlplus'] },
  { n: 'Joyn', a: ['joyn'] },
  { n: 'Joyn PLUS+', a: ['joyn plus', 'joynplus'] },
  { n: 'Apple TV+', a: ['apple tv', 'apple tv plus', 'appletv'] },
  { n: 'Paramount+', a: ['paramount', 'paramount plus'] },
  { n: 'MagentaTV', a: ['magentatv', 'magenta tv', 'magenta'] },
  { n: 'DAZN', a: ['dazn'] },
  { n: 'ARD/ZDF Mediathek', a: ['ard mediathek', 'zdf mediathek', 'zdfmediathek', 'ard', 'zdf', 'ard zdf mediathek', 'arte', 'arte mediathek', '3sat'] },
  { n: 'Crunchyroll', a: ['crunchyroll'] },
];
// Name aus Internet/Katalog → bekannter Anbieter (genauer Name zuerst, dann längster passender Anfang)
const anbCache = new Map();
function canonAnbieter(name) {
  const f = fold(name);
  if (anbCache.has(f)) return anbCache.get(f);
  let hit = ANBIETER.find(p => p.a.includes(f) || fold(p.n) === f)?.n || null;
  if (!hit) {
    let best = 0;
    for (const p of ANBIETER) for (const a of p.a) if (f.startsWith(a + ' ') && a.length > best) { best = a.length; hit = p.n; }
  }
  anbCache.set(f, hit);
  return hit;
}
// Gehört der Dienst zu meinen Anbietern? (eigene Namen: gleicher Name oder Anfang)
function istMeiner(name) {
  if (!meineAnbieter.length || !name) return false;
  const c = canonAnbieter(name), f = fold(name);
  return meineAnbieter.some(m => (c && m === c) || fold(m) === f || (fold(m) && f.startsWith(fold(m) + ' ')));
}
const kaufArt = (art) => /kauf|leih/i.test(art || '');
// ✓ = ohne Zusatzkosten schaubar: eigener Anbieter (nicht Kauf/Leihe) oder kostenlos
const inklusive = (s) => (istMeiner(s.anbieter) && !kaufArt(s.art)) || /kostenlos|gratis|free/i.test(s.art || '');
const beiMir = (list) => (list || []).some(inklusive);

function renderAnbieterSettings() {
  const box = $('mn-anb');
  if (!box) return;
  const all = [...ANBIETER.map(p => p.n), ...meineAnbieter.filter(m => !ANBIETER.some(p => p.n === m))];
  box.replaceChildren(...all.map(n => h('button', { type: 'button', class: 'achip', 'aria-pressed': String(meineAnbieter.includes(n)), 'data-anb': n, text: n })));
  $('mn-anb-n').textContent = meineAnbieter.length ? `${meineAnbieter.length} ausgewählt` : 'Noch keine ausgewählt';
}
async function saveSettings(patch) {
  if (!settingsLoaded) { toast('Einstellungen sind noch nicht geladen – bitte kurz warten.'); return false; }
  try { await write(SETTINGS_ID, () => store.setSettings(patch)); return true; } catch { return false; }
}
async function toggleAnbieter(n) {
  const next = meineAnbieter.includes(n) ? meineAnbieter.filter(x => x !== n) : [...meineAnbieter, n];
  const prev = meineAnbieter;
  meineAnbieter = next; renderAnbieterSettings(); render();
  if (!await saveSettings({ anbieter: next })) { meineAnbieter = prev; renderAnbieterSettings(); render(); }
}

// ---------- Für dich: Empfehlungen (claude.use("sample") mit Websuche, nur auf Klick) ----------
const rec = { busy: false, open: null, added: new Set() }; // added: gerade übernommene Titel bleiben sichtbar
function normRec(o, neu) {
  if (!isObj(o)) return null;
  const titel = str(o.titel, 160);
  if (!titel) return null;
  const art = ARTEN.some(a => a.id === o.art) ? o.art : 'serie';
  const seen = new Set();
  const quellen = (Array.isArray(o.quellen) ? o.quellen : []).map(q => {
    const url = httpsUrl(isObj(q) ? q.url : q);
    return url ? { url, titel: str(isObj(q) ? (q.titel ?? q.title) : '', 120) } : null;
  }).filter(q => q && !seen.has(q.url) && seen.add(q.url)).slice(0, 6);
  const status = typeof o.status === 'string' ? o.status.trim().toLowerCase() : null;
  return {
    titel, art, originaltitel: strOrNull(o.originaltitel, 160), jahr: intOrNull(o.jahr, 1880, 2100),
    warum: strOrNull(o.warum, 300),
    anbieter: (Array.isArray(o.anbieter) ? o.anbieter : []).map(s => isObj(s) ? { anbieter: strOrNull(s.anbieter, 60), art: strOrNull(s.art, 30) } : null).filter(s => s && s.anbieter).slice(0, 8),
    staffeln: art === 'film' ? null : intOrNull(o.staffeln, 0, 500),
    status: SERIEN_STATUS.some(x => x.id === status) ? status : null,
    quellen,
    ...(neu ? { erscheint: dateOrNull(o.erscheint), zeitraum: strOrNull(o.zeitraum, 60) } : {}),
  };
}
function normRecs(o) {
  if (!isObj(o)) return null;
  const list = (v, neu) => (Array.isArray(v) ? v : []).map(x => normRec(x, neu)).filter(Boolean).slice(0, 20);
  return { stand: str(o.stand, 40), passend: list(o.passend, false), neuerscheinungen: list(o.neuerscheinungen, true) };
}
const inListe = (titel) => { const f = fold(titel); return [...items.values()].some(e => fold(e.titel) === f); };
const istAusgeblendet = (titel) => { const f = fold(titel); return ausgeblendet.some(t => fold(t) === f); };
function recPrompt() {
  const liked = [...items.values()].filter(e => e.bewertung >= 4)
    .sort((a, b) => b.bewertung - a.bewertung || (b.geaendert || b.hinzugefuegt).localeCompare(a.geaendert || a.hinzugefuegt)).slice(0, 25)
    .map(e => { const i = displayInfo(e)?.info; const j = i?.jahr || i?.startJahr; return `- ${e.titel} (${artName(e.art)}${j ? ', ' + j : ''}, ${e.bewertung} von 5 Sternen${e.tags.length ? ', ' + e.tags.slice(0, 5).join(', ') : ''})`; });
  const known = [...new Set([...items.values()].map(e => e.titel))].slice(0, 300);
  const hidden = ausgeblendet.slice(-150);
  return `Du empfiehlst Serien, Filme und Reality-Formate, die in DEUTSCHLAND per Streaming verfügbar sind. Recherchiere im Web. Heute ist ${todayIso()}.

Meine Streaming-Anbieter: ${meineAnbieter.length ? meineAnbieter.join(', ') : 'keine angegeben'}

Diese Titel mag ich (Titel, Art, Jahr, Bewertung, Genre):
${liked.length ? liked.join('\n') : '- (noch keine Bewertungen – schlage allgemein beliebte, gut bewertete Titel vor)'}

Diese Titel NICHT vorschlagen (kenne ich schon oder interessieren mich nicht):
${JSON.stringify([...known, ...hidden])}

Aufgabe:
1. "passend": etwa 10 Titel, die zu meinem Geschmack passen und vor allem bei meinen Anbietern verfügbar sind (andere sind erlaubt, dann "beiMeinenAnbietern": false). "warum": 1 Satz auf Deutsch mit Bezug zu konkreten Titeln, die ich mag.
2. "neuerscheinungen": neue (letzte ca. 2 Monate) oder angekündigte Serien/Staffeln/Filme bei Streamingdiensten in Deutschland, die zu meinem Geschmack passen, bevorzugt bei meinen Anbietern. "erscheint": Datum JJJJ-MM-TT, wenn bekannt, sonst null und Zeitraum als Text in "zeitraum".

Antworte NUR mit einem JSON-Objekt, ohne Text davor oder danach und ohne Markdown:
{"passend":[{"titel":"…","originaltitel":null,"art":"serie","jahr":2020,"warum":"…","anbieter":[{"anbieter":"Netflix","art":"Abo"}],"beiMeinenAnbietern":true,"staffeln":3,"status":"laufend","quellen":[{"titel":"…","url":"https://…"}]}],
 "neuerscheinungen":[{"titel":"…","originaltitel":null,"art":"serie","jahr":2027,"warum":"…","anbieter":[{"anbieter":"Netflix","art":"Abo"}],"beiMeinenAnbietern":true,"staffeln":null,"status":null,"erscheint":"2027-01-15","zeitraum":null,"quellen":[]}]}

Regeln: nichts erfinden; unbekannt = null bzw. []; "art" ist "serie", "film" oder "reality"; "status" ist "abgeschlossen", "laufend", "abgesetzt" oder null; "anbieter"."art" ist "Abo", "Kauf", "Leihe" oder "kostenlos"; nur https-Links; alle Texte auf Deutsch.`;
}
async function holeVorschlaege() {
  if (rec.busy || !ai.ok) return;
  if (Date.now() < ai.pauseUntil) return toast('Zu viele Anfragen – bitte in einer Minute nochmal versuchen.');
  if (store?.kind === 'online' && !dataLoaded) return toast('Liste wird noch geladen – bitte kurz warten.');
  rec.busy = true; renderFuer();
  try {
    const res = await ai.sample(recPrompt(), { webSearch: true, modelTier: 'default' });
    let t = typeof res?.text === 'string' ? res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '') : '';
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    let obj = null;
    try { obj = a >= 0 && b > a ? JSON.parse(t.slice(a, b + 1)) : null; } catch { obj = null; }
    const r = normRecs(isObj(obj) ? { ...obj, stand: new Date().toISOString() } : null);
    if (!r || (!r.passend.length && !r.neuerscheinungen.length)) { toast('Die Antwort war nicht lesbar – bitte später nochmal versuchen.'); return; }
    recs = r;
    try { await write(RECS_ID, () => store.setRecs(r)); } catch { /* bleibt bis zum Neuladen sichtbar */ }
    toast(`${r.passend.length + r.neuerscheinungen.length} Vorschläge geholt.`);
  } catch (err) {
    const c = err?.code;
    if (c === 'not_granted' || c === 'capability_disabled' || c === 'capability_removed') { ai.ok = false; toast('Infos aus dem Internet sind hier nicht verfügbar.'); render(); }
    else if (c === 'rate_limited') { ai.pauseUntil = Date.now() + 60000; toast('Zu viele Anfragen – bitte in einer Minute nochmal versuchen.'); }
    else toast('Vorschläge konnten nicht geholt werden.');
  } finally { rec.busy = false; renderFuer(); if (view.tab === 'kalender') renderCal(); }
}
function anbieterSpans(list, max = 99) {
  const sorted = [...list].sort((a, b) => inklusive(b) - inklusive(a));
  return sorted.slice(0, max).map((s, i) => h('span', { class: inklusive(s) ? 'own' : '' }, i ? ' · ' : '', (inklusive(s) ? '✓ ' : '') + anbieterKurz(s)));
}
function recRow(r, key, neu) {
  const open = rec.open === key, have = inListe(r.titel);
  const meta = [h('span', { class: 'm-art art-' + r.art, text: artName(r.art) })];
  if (neu && (r.erscheint || r.zeitraum)) meta.push(h('span', { class: 'm-up staffel', text: r.erscheint ? fmtDate(r.erscheint).slice(0, 6) + (r.erscheint >= todayIso() ? '' : ' neu') : r.zeitraum }));
  else if (r.jahr) meta.push(h('span', { text: String(r.jahr) }));
  if (r.staffeln != null) meta.push(h('span', { text: staffelnText(r.staffeln) }));
  if (have) meta.push(h('span', { class: 'm-have', text: 'in deiner Liste' }));
  const det = [
    r.warum ? h('p', { class: 'desc', text: r.warum }) : null,
    kvList([
      ['Original', r.originaltitel && fold(r.originaltitel) !== fold(r.titel) ? r.originaltitel : ''],
      ['Jahr', r.jahr ? String(r.jahr) : ''],
      ['Stand', SERIEN_STATUS.find(x => x.id === r.status)?.name || ''],
      ['Erscheint', neu ? (r.erscheint ? `${fmtDate(r.erscheint)} · ${relDays(r.erscheint)}` : r.zeitraum || '') : ''],
      ['Streaming', r.anbieter.length ? h('span', { class: 'svc' }, r.anbieter.map(s => h('span', { class: 'bd svc-b' + (inklusive(s) ? ' own' : ''), text: (inklusive(s) ? '✓ ' : '') + (s.art ? `${s.anbieter} · ${s.art}` : s.anbieter) }))) : ''],
    ]),
    quellenEl('rec:' + key, r.quellen),
    h('div', { class: 'c-acts' },
      have ? h('span', { class: 'hint', text: 'Steht schon in deiner Liste.' })
        : h('button', { type: 'button', class: 'btn sm pri', 'data-rec': 'add', 'data-key': key }, '＋ Merkliste'),
      h('button', { type: 'button', class: 'btn sm', 'data-rec': 'hide', 'data-key': key }, 'Kein Interesse')),
  ];
  return h('li', { class: 'card rec' + (open ? ' open' : '') + (beiMir(r.anbieter) ? ' mine-p' : ''), 'data-key': key },
    h('h3', { class: 'c-h' }, h('button', { type: 'button', class: 'c-row', id: 'rt-' + key, 'aria-expanded': String(open), 'aria-controls': 'rd-' + key },
      h('span', { class: 'c-title', text: r.titel }),
      h('span', { class: 'c-meta' }, meta),
      r.anbieter.length ? h('span', { class: 'c-svc' }, anbieterSpans(r.anbieter, 4)) : null,
      r.warum ? h('span', { class: 'c-why', text: r.warum }) : null,
      chevron())),
    h('div', { class: 'c-det', id: 'rd-' + key, role: 'region', 'aria-labelledby': 'rt-' + key }, h('div', { class: 'c-in' }, ...det)));
}
const recByKey = (key) => { const [k, n] = key.split('-'); return recs?.[k === 'n' ? 'neuerscheinungen' : 'passend']?.[Number(n)] || null; };
// schon in der Liste (außer gerade übernommen) oder "Kein Interesse" → nicht zeigen
const recVisible = (r) => !istAusgeblendet(r.titel) && (!inListe(r.titel) || rec.added.has(fold(r.titel)));
function renderFuer() {
  const sec = $('fuer');
  if (!sec || view.tab !== 'fuer') return;
  const btn = $('fu-go');
  btn.disabled = rec.busy || !ai.ok;
  btn.textContent = rec.busy ? 'Suche Vorschläge …' : recs ? '↻ Aktualisieren' : '✦ Vorschläge holen';
  btn.setAttribute('aria-busy', rec.busy ? 'true' : 'false');
  $('fu-off').hidden = ai.ok;
  $('fu-stand').textContent = recs?.stand ? `Stand: ${whenText(recs.stand)}` : '';
  $('fu-anb').textContent = meineAnbieter.length ? `Deine Anbieter: ${meineAnbieter.join(', ')}` : 'Tipp: Wähle im Menü deine Streaming-Anbieter, dann passen die Vorschläge besser.';
  const sig = JSON.stringify([recs, rec.open, ausgeblendet, meineAnbieter, [...items.values()].map(e => e.titel), todayIso()]);
  if (sec.dataset.sig === sig) return;
  sec.dataset.sig = sig;
  for (const [k, field, ul] of [['p', 'passend', 'fu-pass'], ['n', 'neuerscheinungen', 'fu-neu']]) {
    const list = (recs?.[field] || []).map((r, n) => [r, `${k}-${n}`]).filter(([r]) => recVisible(r));
    if (field === 'passend') list.sort((a, b) => beiMir(b[0].anbieter) - beiMir(a[0].anbieter));
    else list.sort((a, b) => (a[0].erscheint || '9999') < (b[0].erscheint || '9999') ? -1 : 1);
    $(ul).replaceChildren(...list.map(([r, key]) => recRow(r, key, k === 'n')));
    $(ul + '-h').hidden = !list.length;
  }
  $('fu-empty').hidden = !!(recs && (recs.passend.some(recVisible) || recs.neuerscheinungen.some(recVisible)));
}
async function recAdd(key) {
  const r = recByKey(key);
  if (!r || !store) return;
  if (inListe(r.titel)) return toast('Steht schon in deiner Liste.');
  const film = r.art === 'film';
  const termine = r.erscheint ? [{ datum: r.erscheint, art: film ? 'film' : 'staffelstart', anbieter: r.anbieter[0]?.anbieter || null, staffel: null, folge: null, titel: null }] : [];
  const k = katalogFind(r.titel, r.art);
  const info = normInfo({
    gefunden: true, originaltitel: r.originaltitel, jahr: r.jahr ?? k?.j ?? null, staffeln: r.staffeln ?? (film ? null : k?.s ?? null),
    status: r.status ?? (film ? null : k?.st ?? null), startJahr: film ? null : (k?.j ?? r.jahr ?? null), endJahr: film ? null : k?.e ?? null,
    streaming: r.anbieter, termine, hinweis: r.warum ? `Vorschlag: ${r.warum}` : null, quellen: r.quellen, sender: k?.sd || null,
  });
  const now = new Date().toISOString();
  const nid = newId();
  const doc = { v: SCHEMA_V, titel: r.titel, art: r.art, liste: '', status: 'merkliste', bewertung: 0, gesehenWann: '', staffelnGesehen: '', notizen: '', tags: [],
    hinzugefuegt: now, geaendert: now, info, infoStand: now, infoQuelle: 'web' };
  rec.added.add(fold(r.titel));
  try { await write(nid, () => store.set(nid, doc)); toast(`„${r.titel}“ steht jetzt auf deiner Merkliste.`); } catch { /* gemeldet */ }
}
async function recHide(key) {
  const r = recByKey(key);
  if (!r) return;
  const prev = ausgeblendet;
  ausgeblendet = [...ausgeblendet.filter(t => fold(t) !== fold(r.titel)), r.titel].slice(-500);
  if (rec.open === key) rec.open = null;
  renderFuer();
  if (await saveSettings({ ausgeblendet })) toast(`„${r.titel}“ wird nicht mehr vorgeschlagen.`);
  else { ausgeblendet = prev; renderFuer(); }
}
function toggleRec(key) {
  const sec = $('fuer');
  if (rec.open && rec.open !== key) {
    const prev = sec.querySelector(`.rec[data-key="${rec.open}"]`);
    prev?.classList.remove('open'); prev?.querySelector('.c-row')?.setAttribute('aria-expanded', 'false');
  }
  rec.open = rec.open === key ? null : key;
  const el = sec.querySelector(`.rec[data-key="${key}"]`);
  el?.classList.toggle('open', rec.open === key);
  el?.querySelector('.c-row')?.setAttribute('aria-expanded', String(rec.open === key));
  sec.dataset.sig = JSON.stringify([recs, rec.open, ausgeblendet, meineAnbieter, [...items.values()].map(e => e.titel), todayIso()]);
}
// Vorschläge mit Datum für den Kalender
function recEvents() {
  if (!view.calVorschlag || !recs) return [];
  return recs.neuerscheinungen.map((r, n) => [r, 'n-' + n]).filter(([r]) => r.erscheint && recVisible(r) && !inListe(r.titel))
    .map(([r, key]) => ({ id: 'rec:' + key, key, rec: true, e: { titel: r.titel }, t: { datum: r.erscheint, art: r.art === 'film' ? 'film' : 'staffelstart', staffel: null, folge: null, titel: null, anbieter: r.anbieter[0]?.anbieter || null } }));
}

function resetFilters() {
  view.rubrik = 'alle'; view.status = 'alle'; view.anbieter = 'alle'; view.meine = false; view.q = ''; $('q').value = '';
  saveView(); render(); renderFilterSheet();
}

// ---------- Rückfrage ----------
function confirmBox(msg, yes = 'OK', danger = false) {
  const d = $('confirm');
  $('cf-msg').textContent = msg;
  const y = $('cf-yes'), n = $('cf-no');
  y.textContent = yes; y.classList.toggle('danger', danger); y.classList.toggle('pri', !danger);
  return new Promise((resolve) => {
    const done = (v) => { y.onclick = n.onclick = null; d.onclose = null; if (d.open) d.close(); resolve(v); };
    y.onclick = () => done(true); n.onclick = () => done(false);
    d.onclose = () => { if (!d.open) done(false); }; // späte close-Meldung einer vorigen Rückfrage ignorieren
    d.showModal(); n.focus();
  });
}

// ---------- Kategorien ----------
async function saveKats(next) {
  if (!settingsLoaded) { toast('Einstellungen sind noch nicht geladen – bitte kurz warten.'); return false; }
  try { await write(SETTINGS_ID, () => store.setSettings({ kategorien: next })); kategorien = next; render(); renderKats(); return true; }
  catch { return false; }
}
async function addKat(name) {
  name = str(name, 40);
  if (!name) return null;
  const ex = kategorien.find(k => k.name.toLowerCase() === name.toLowerCase());
  if (ex) return ex.id;
  const k = { id: newId('k'), name };
  return (await saveKats([...kategorien, k])) ? k.id : null;
}
function renderKats() {
  const ul = $('mn-kats');
  if (!kategorien.length) { ul.replaceChildren(h('li', { class: 'hint', text: settingsLoaded ? 'Noch keine eigenen Listen.' : 'Lade …' })); return; }
  ul.replaceChildren(...kategorien.map(k => {
    const n = [...items.values()].filter(e => e.liste === k.id).length;
    const inp = h('input', { type: 'text', value: k.name, maxlength: 40, 'aria-label': `Name der Liste ${k.name}` });
    return h('li', { class: 'kat-row' }, inp, h('small', { text: String(n) }),
      h('button', { type: 'button', class: 'btn sm', onclick: async () => {
        const name = str(inp.value, 40);
        if (!name || name === k.name) return;
        if (await saveKats(kategorien.map(x => x.id === k.id ? { ...x, name } : x))) toast('Umbenannt.');
      } }, 'Umbenennen'),
      h('button', { type: 'button', class: 'btn sm danger', onclick: async () => {
        if (!await confirmBox(`Liste „${k.name}“ löschen? ${n ? `Die ${n} Einträge darin bleiben erhalten, nur ohne Liste.` : ''}`, 'Löschen', true)) return;
        if (!await saveKats(kategorien.filter(x => x.id !== k.id))) return;
        for (const [id, e] of items) if (e.liste === k.id) await write(id, () => store.update(id, keepExtras(id, { liste: '' }))).catch(() => {});
        toast('Liste gelöscht.');
      } }, 'Löschen'));
  }));
}

// ---------- Editor ----------
let editing = null; // { id|null }
function segButtons(box, defs, name, current, onPick) {
  box.replaceChildren(...defs.map(d => h('button', { type: 'button', class: 'sg', 'data-v': d.id, 'aria-pressed': String(d.id === current) }, d.name)));
  box.onclick = (ev) => {
    const b = ev.target.closest('.sg'); if (!b) return;
    for (const x of box.querySelectorAll('.sg')) x.setAttribute('aria-pressed', String(x === b));
    onPick?.(b.dataset.v);
  };
}
const segValue = (box) => box.querySelector('.sg[aria-pressed="true"]')?.dataset.v;
function setSeg(box, v) { for (const x of box.querySelectorAll('.sg')) x.setAttribute('aria-pressed', String(x.dataset.v === v)); }
function artChanged(v) { $('f-stg-wrap').hidden = v === 'film'; $('i-serie').hidden = v === 'film'; }
function setStars(n) {
  const box = $('f-stars');
  box.dataset.v = String(n);
  box.querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i < n)); b.textContent = i < n ? '★' : '☆'; });
  box.querySelector('.st-lbl').textContent = n ? `${n} von 5` : 'keine';
}
function fillListe(sel, current) {
  sel.replaceChildren(h('option', { value: '' }, '– keine –'),
    ...kategorien.map(k => h('option', { value: k.id, selected: k.id === current || null }, k.name)),
    h('option', { value: '__neu' }, '＋ Neue Liste …'));
  sel.value = kategorien.some(k => k.id === current) ? current : '';
}

function openEditor(id = null) {
  const e = id ? items.get(id) : null;
  if (id && !e) return;
  editing = { id, kat: null, katSig: null, katFilled: new Map() };
  acClose();
  $('ed-h').textContent = e ? 'Bearbeiten' : 'Neuer Titel';
  $('ed-del').hidden = !e;
  $('f-titel').value = e?.titel || '';
  $('f-dupe').hidden = true;
  const defArt = !e && ARTEN.some(a => a.id === view.rubrik) ? view.rubrik : 'serie';
  segButtons($('f-art'), ARTEN, 'art', e?.art || defArt, artChanged);
  artChanged(e?.art || defArt);
  segButtons($('f-status'), STATUS, 'status', e?.status || (view.status !== 'alle' ? view.status : 'gesehen'));
  setStars(e?.bewertung || 0);
  fillListe($('f-liste'), e?.liste || (view.rubrik.startsWith('k:') ? view.rubrik.slice(2) : ''));
  $('f-neu-wrap').hidden = true; $('f-neu').value = '';
  $('f-notizen').value = e?.notizen || '';
  $('f-wann').value = e?.gesehenWann || '';
  $('f-stg').value = e?.staffelnGesehen || '';
  $('f-tags').value = e?.tags.join(', ') || '';
  $('f-more').open = !!(e && (e.notizen || e.gesehenWann || e.staffelnGesehen || e.tags.length));
  const i = e?.info;
  const setv = (k, v) => { $(k).value = v ?? ''; };
  setv('i-jahr', i?.jahr); setv('i-orig', i?.originaltitel); setv('i-staffeln', i?.staffeln); setv('i-folgen', i?.folgen);
  setv('i-stream', i?.streaming.map(s => s.art ? `${s.anbieter} (${s.art})` : s.anbieter).join(', '));
  setv('i-ns-nr', i?.neueStaffel?.staffel); setv('i-ns-datum', i?.neueStaffel?.datum); setv('i-ns-zeit', i?.neueStaffel?.zeitraum);
  setv('i-status', i?.status); setv('i-start', i?.startJahr); setv('i-end', i?.endJahr);
  $('f-info').open = false;
  // Ohne gespeicherte Infos: Katalog-Werte vorbelegen (gespeichert wird nur, wenn du etwas änderst)
  const d = e ? displayInfo(e) : null;
  if (e && !i && d?.kat) fillFromKatalog(d.kat, { onlyEmpty: true });
  $('f-info').dataset.sig = infoFormSig();
  showEditorStatus(e ? e.art : null, d, e?.infoStand);
  $('f-web-wrap').hidden = !ai.ok || !!e;
  $('f-web').checked = true;
  $('editor').showModal();
  if (!e) $('f-titel').focus();
  else $('ed-h').closest('dialog').querySelector('.sh-body').scrollTop = 0;
}
const INFO_FIELDS = ['i-jahr', 'i-orig', 'i-staffeln', 'i-folgen', 'i-status', 'i-start', 'i-end', 'i-stream', 'i-ns-nr', 'i-ns-datum', 'i-ns-zeit'];
function showEditorStatus(art, d, stand) {
  const box = $('f-stat');
  const el = art ? statusBox(art, d, stand) : null;
  box.replaceChildren(...(el ? [el] : []));
  box.hidden = !el;
}
// Katalog-Werte ins Formular "Infos selbst eintragen": leere Felder (und Felder, die eine frühere
// Auswahl gefüllt hat und die seitdem unverändert sind) werden gesetzt, eigene Eingaben bleiben.
function fillFromKatalog(k, { onlyEmpty = false } = {}) {
  const ki = katalogInfo(k);
  const film = k.k === 'film';
  const vals = { 'i-jahr': ki.jahr, 'i-orig': ki.originaltitel, 'i-staffeln': film ? null : ki.staffeln,
    'i-status': film ? null : ki.status, 'i-start': film ? null : ki.startJahr, 'i-end': film ? null : ki.endJahr };
  const filled = editing.katFilled;
  for (const [f, v] of Object.entries(vals)) {
    const el = $(f), cur = el.value;
    const mine = filled.has(f) && filled.get(f) === cur;
    if (cur && !mine) continue;
    if (onlyEmpty && cur) continue;
    el.value = v ?? '';
    if (el.value) filled.set(f, el.value); else filled.delete(f);
  }
  editing.kat = k;
  editing.katSig = infoFormSig();
}
const infoFormSig = () => INFO_FIELDS.map(k => $(k).value).join('\u0001');
function infoFromForm() {
  const v = (k) => $(k).value.trim();
  const num = (k) => (v(k) ? Number(v(k)) : null);
  const streaming = v('i-stream').split(',').map(s => s.trim()).filter(Boolean).map(s => {
    const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(s);
    return m ? { anbieter: m[1], art: m[2] } : { anbieter: s, art: null };
  });
  const nsNr = num('i-ns-nr'), nsD = v('i-ns-datum'), nsZ = v('i-ns-zeit');
  return normInfo({
    jahr: num('i-jahr'), originaltitel: v('i-orig'), staffeln: num('i-staffeln'), folgen: num('i-folgen'),
    status: v('i-status') || null, startJahr: num('i-start'), endJahr: num('i-end'),
    streaming, neueStaffel: nsNr || nsD || nsZ ? { angekuendigt: true, staffel: nsNr, datum: nsD, zeitraum: nsZ, anbieter: editing?.id ? items.get(editing.id)?.info?.neueStaffel?.anbieter : null } : null,
  });
}

async function saveEditor() {
  const titel = str($('f-titel').value, 160);
  if (!titel) { $('f-titel').focus(); toast('Bitte einen Titel eingeben.'); return; }
  if (!store) { toast('Speicher ist noch nicht bereit.'); return; }
  let liste = $('f-liste').value;
  if (liste === '__neu') {
    liste = (await addKat($('f-neu').value)) || '';
  }
  const art = segValue($('f-art')) || 'serie';
  const user = {
    titel, art, liste,
    status: segValue($('f-status')) || 'gesehen',
    bewertung: Number($('f-stars').dataset.v) || 0,
    gesehenWann: str($('f-wann').value, 60),
    staffelnGesehen: art === 'film' ? '' : str($('f-stg').value, 40),
    notizen: str($('f-notizen').value, 4000),
    tags: [...new Set($('f-tags').value.split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 20),
    geaendert: new Date().toISOString(),
  };
  const sigNow = infoFormSig();
  const infoChanged = $('f-info').dataset.sig !== sigNow;
  // Nur per Katalog-Auswahl gefüllt (danach nichts selbst geändert) → Quelle "Katalog"
  const vomKatalog = !!editing?.kat && editing.katSig === sigNow;
  const id = editing?.id;
  const old = id ? items.get(id) : null;
  const infoPatch = () => {
    const neu = infoFromForm();
    if (old?.info) { neu.beschreibung = old.info.beschreibung; neu.hinweis = old.info.hinweis; neu.quellen = old.info.quellen; neu.gefunden = old.info.gefunden; neu.sender = old.info.sender;
      neu.termine = old.info.termine; neu.zuletzt = old.info.zuletzt; neu.naechste = old.info.naechste; }
    if (!neu.sender && editing?.kat?.sd) neu.sender = str(editing.kat.sd, 60);
    if (vomKatalog && old?.infoQuelle === 'web') return { info: neu }; // Lücken aus dem Katalog gefüllt, Quelle bleibt
    return { info: neu, infoStand: new Date().toISOString(), infoQuelle: vomKatalog ? 'katalog' : 'manuell' };
  };
  const web = !id && ai.ok && $('f-web').checked;
  $('editor').close();
  try {
    if (id) {
      const patch = { ...user };
      if (infoChanged) Object.assign(patch, infoPatch());
      await write(id, () => store.update(id, keepExtras(id, patch)));
      toast('Gespeichert.');
    } else {
      const nid = newId();
      const doc = { v: SCHEMA_V, ...user, hinzugefuegt: new Date().toISOString(), info: null, infoStand: '', infoQuelle: '' };
      if (infoChanged) Object.assign(doc, infoPatch());
      await write(nid, () => store.set(nid, doc));
      toast(`„${titel}“ hinzugefügt.`);
      if (web) lookup(nid, { entry: doc });
    }
  } catch { /* Meldung kam schon */ }
}

async function deleteEntry(id) {
  const e = items.get(id);
  if (!e) return;
  if (!await confirmBox(`„${e.titel}“ wirklich löschen? Notizen und Bewertung gehen verloren.`, 'Löschen', true)) return;
  $('editor').close();
  try { await write(id, () => store.remove(id)); toast('Gelöscht.'); } catch { /* gemeldet */ }
}

// ---------- Export / Import ----------
function exportJson() {
  const data = {
    format: 'medien-liste', version: 1, exportiert: new Date().toISOString(),
    kategorien, anbieter: meineAnbieter, eintraege: [...raws.entries()].map(([id, d]) => ({ ...d, id })), // mit allen Feldern
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `serien-filme-${todayIso()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`${items.size} Einträge exportiert.`);
}
async function importData(obj, label = 'Datei') {
  const list = Array.isArray(obj?.eintraege) ? obj.eintraege : isObj(obj?.eintraege) ? Object.entries(obj.eintraege).map(([id, e]) => ({ id, ...e })) : null;
  if (!list) { toast(`${label} enthält keine Liste von Serien & Filmen.`); return; }
  const kats = (Array.isArray(obj.kategorien) ? obj.kategorien : []).filter(isObj).map(k => ({ id: str(k.id, 40), name: str(k.name, 40) })).filter(k => k.id && k.name);
  const neu = kats.filter(k => !kategorien.some(x => x.id === k.id));
  if (!await confirmBox(`${list.length} Einträge${neu.length ? ` und ${neu.length} Listen` : ''} übernehmen? Gleiche Einträge werden ersetzt – außer sie sind hier neuer.`, 'Übernehmen')) return false;
  if (neu.length && !await saveKats([...kategorien, ...neu])) return false;
  let n = 0, skip = 0;
  for (const raw of list) {
    if (!isObj(raw)) continue;
    const id = /^[A-Za-z0-9-][A-Za-z0-9_-]{0,59}$/.test(raw.id || '') ? raw.id : newId();
    const { id: _x, ...fields } = raw;
    const doc = normEntry(fields);
    if (!doc.hinzugefuegt) doc.hinzugefuegt = new Date().toISOString();
    const cur = items.get(id);
    if (cur) {
      const stamp = (e) => e.geaendert || e.hinzugefuegt || '';
      if (stamp(cur) > stamp(doc) || sameEntry(cur, doc)) { skip++; continue; } // hier neuer oder gleich: bleibt
    }
    // unbekannte Felder aus Datei und vorhandenem Dokument bleiben erhalten
    const full = { ...clone(raws.get(id) || {}), ...clone(fields), ...doc };
    if (isObj(raws.get(id)?.info) && isObj(doc.info)) full.info = { ...clone(raws.get(id).info), ...clone(isObj(fields.info) ? fields.info : {}), ...doc.info };
    else if (isObj(fields.info) && isObj(doc.info)) full.info = { ...clone(fields.info), ...doc.info };
    full.v = Math.max(Number(full.v) || 0, SCHEMA_V);
    try { await write(id, () => store.set(id, full)); n++; } catch { break; }
  }
  toast(`${n} Einträge übernommen${skip ? `, ${skip} waren hier schon aktuell` : ''}.`);
  return true;
}

// ---------- Ereignisse ----------
$('q').addEventListener('input', (e) => { view.q = e.target.value; render(); });
$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  if (b.dataset.act === 'kats') { openMenu(); $('mn-kat-name').focus(); return; }
  view.rubrik = b.dataset.rubrik; saveView(); render();
});
$('list').addEventListener('click', (e) => {
  const id = e.target.closest('.card')?.dataset.id;
  if (!id) return;
  const b = e.target.closest('[data-act]');
  if (!b) { if (e.target.closest('.c-row')) toggleCard(id); return; }
  if (b.dataset.act === 'edit') openEditor(id);
  else if (b.dataset.act === 'web') lookup(id);
  else if (b.dataset.act === 'kat') takeKatalog(id);
});
for (const box of [$('soon-list'), $('cal')]) box.addEventListener('click', (e) => {
  const b = e.target.closest('[data-goto]'); if (b) goto(b.dataset.goto);
});
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab'); if (!b || b.dataset.tab === view.tab) return;
  view.tab = b.dataset.tab; saveView(); render();
  scrollTo({ top: 0 });
});
$('cal-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-day]'); if (!b) return;
  cal.sel = cal.sel === b.dataset.day ? '' : b.dataset.day; renderCal();
});
$('cal-prev').addEventListener('click', () => calMove(-1));
$('cal-next').addEventListener('click', () => calMove(1));
$('cal-today').addEventListener('click', () => calMove(0));
$('cal-ics').addEventListener('click', exportIcs);
$('cal-rec').addEventListener('change', (e) => { view.calVorschlag = e.target.checked; saveView(); renderCal(); });
$('cal').addEventListener('click', (e) => {
  const b = e.target.closest('[data-recgo]'); if (!b) return;
  view.tab = 'fuer'; saveView(); rec.open = b.dataset.recgo; render(); scrollTo({ top: 0 });
  document.querySelector(`#fuer .rec[data-key="${b.dataset.recgo}"]`)?.scrollIntoView({ block: 'start' });
});
$('fu-go').addEventListener('click', holeVorschlaege);
$('fuer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rec]');
  if (b) { if (b.dataset.rec === 'add') recAdd(b.dataset.key); else recHide(b.dataset.key); return; }
  const row = e.target.closest('.rec .c-row');
  if (row) toggleRec(row.closest('.rec').dataset.key);
});
$('mn-anb').addEventListener('click', (e) => { const b = e.target.closest('[data-anb]'); if (b) toggleAnbieter(b.dataset.anb); });
$('mn-anb-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = str($('mn-anb-name').value, 60);
  if (!name) return;
  const c = canonAnbieter(name) || name;
  if (meineAnbieter.some(m => fold(m) === fold(c))) { $('mn-anb-name').value = ''; return; }
  if (await saveSettings({ anbieter: [...meineAnbieter, c] })) { meineAnbieter = [...meineAnbieter, c]; $('mn-anb-name').value = ''; renderAnbieterSettings(); render(); }
});
$('add-btn').addEventListener('click', () => openEditor());
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === d) d.close(); // Tipp auf den Hintergrund schließt
  });
}
$('ed-form').addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });
$('ed-del').addEventListener('click', () => editing?.id && deleteEntry(editing.id));
$('f-liste').addEventListener('change', (e) => {
  const neu = e.target.value === '__neu';
  $('f-neu-wrap').hidden = !neu;
  if (neu) { if (!settingsLoaded) { toast('Einstellungen werden noch geladen.'); e.target.value = ''; $('f-neu-wrap').hidden = true; } else $('f-neu').focus(); }
});
function checkDupe() {
  const t = $('f-titel').value.trim().toLowerCase();
  const dupe = t && [...items.entries()].find(([id, e]) => id !== editing?.id && e.titel.toLowerCase() === t);
  $('f-dupe').hidden = !dupe;
  if (dupe) $('f-dupe').textContent = `„${dupe[1].titel}“ steht schon in der Liste (${statusName(dupe[1].status)}).`;
}
$('f-titel').addEventListener('input', () => { checkDupe(); acUpdate(); });

// "Katalog-Infos übernehmen" auf der Karte: speichert, was gerade aus dem Katalog angezeigt wird
async function takeKatalog(id) {
  const e = items.get(id);
  const d = e && displayInfo(e);
  if (!d?.kat) return;
  const patch = e.info ? { info: d.info } : { info: d.info, infoStand: new Date().toISOString(), infoQuelle: 'katalog' };
  try { await write(id, () => store.update(id, keepExtras(id, patch))); toast(`„${e.titel}“: Katalog-Infos gespeichert.`); } catch { /* gemeldet */ }
}

// ---------- Vorschläge beim Tippen (Combobox) ----------
const ac = { list: [], active: -1, open: false, touchAt: 0 };
const acInput = $('f-titel'), acBox = $('f-ac');
function acMeta(k) {
  const film = k.k === 'film';
  const p = statusParts(k.k, katalogInfo(k));
  const parts = [];
  if (k.o && fold(k.o) !== fold(k.t)) parts.push(k.o);
  if (k.sd) parts.push(k.sd);
  if (film) { if (k.j) parts.push(String(k.j)); }
  else if (p) parts.push([...p.rest, p.label ? p.label.toLowerCase() : ''].filter(Boolean).join(' · '));
  return parts.join(' · ');
}
function acRender() {
  const have = new Set([...items.values()].map(e => fold(e.titel)));
  acBox.replaceChildren(...ac.list.map((k, n) => h('li', {
    id: 'ac-' + n, role: 'option', class: 'ac-o', 'aria-selected': String(n === ac.active), 'data-n': n,
  },
  h('span', { class: 'bd art-' + k.k, text: artName(k.k) }),
  h('span', { class: 'ac-tx' }, h('b', { text: k.t }), h('small', { text: acMeta(k) })),
  have.has(fold(k.t)) ? h('span', { class: 'ac-have', text: 'in Liste' }) : null)));
  acInput.setAttribute('aria-activedescendant', ac.active >= 0 ? 'ac-' + ac.active : '');
  if (ac.active < 0) acInput.removeAttribute('aria-activedescendant');
  acBox.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function acFit() {
  // Liste direkt unter dem Feld; Höhe an den sichtbaren Bereich (Bildschirmtastatur) anpassen
  const vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  let top = acBox.getBoundingClientRect().top;
  if (bottom - top < 180) {
    const body = acInput.closest('.sh-body');
    if (body) { body.scrollTop += acInput.getBoundingClientRect().top - body.getBoundingClientRect().top - 8; top = acBox.getBoundingClientRect().top; }
  }
  acBox.style.maxHeight = Math.max(150, Math.min(bottom - top - 8, 8 * 58)) + 'px';
}
function acUpdate() {
  const v = acInput.value;
  ac.list = fold(v) ? katalogSuche(v, 8) : [];
  // genau der schon gewählte Titel: keine Liste mehr nötig
  if (ac.list.length === 1 && editing?.kat === ac.list[0] && ac.list[0].t === v) ac.list = [];
  ac.active = -1;
  if (!ac.list.length) { acClose(); return; }
  ac.open = true; acBox.hidden = false;
  acInput.setAttribute('aria-expanded', 'true');
  acRender();
  acFit();
  $('f-ac-n').textContent = `${ac.list.length} ${ac.list.length === 1 ? 'Vorschlag' : 'Vorschläge'}`;
}
function acClose() {
  if (!acBox) return;
  ac.open = false; ac.active = -1; ac.list = [];
  acBox.hidden = true; acBox.replaceChildren();
  acInput.setAttribute('aria-expanded', 'false');
  acInput.removeAttribute('aria-activedescendant');
}
function acPick(n, viaTouch = false) {
  const k = ac.list[n];
  if (!k || !editing) return;
  acInput.value = k.t;
  setSeg($('f-art'), k.k); artChanged(k.k);
  fillFromKatalog(k);
  showEditorStatus(k.k, { info: katalogInfo(k), quelle: 'katalog', ergaenzt: false });
  acClose();
  checkDupe();
  $('f-ac-n').textContent = `${k.t} übernommen`;
  if (viaTouch) acInput.blur(); else acInput.focus();
}
acInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    if (!ac.open) { acUpdate(); if (!ac.open) return; }
    ev.preventDefault();
    const n = ac.list.length, d = ev.key === 'ArrowDown' ? 1 : -1;
    ac.active = ac.active < 0 ? (d > 0 ? 0 : n - 1) : (ac.active + d + n) % n;
    acRender();
  } else if (ev.key === 'Enter' && ac.open && ac.active >= 0) {
    ev.preventDefault(); acPick(ac.active);
  } else if (ev.key === 'Escape' && ac.open) {
    ev.preventDefault(); ev.stopPropagation(); acClose();
  }
});
acInput.addEventListener('focus', () => { if (acInput.value && !ac.open && !editing?.kat) acUpdate(); });
acInput.addEventListener('blur', () => {
  setTimeout(() => { if (document.activeElement !== acInput && Date.now() - ac.touchAt > 700) acClose(); }, 120);
});
acBox.addEventListener('pointerdown', (ev) => { ac.touchAt = Date.now(); if (ev.pointerType === 'mouse') ev.preventDefault(); });
acBox.addEventListener('mousedown', (ev) => ev.preventDefault()); // Fokus bleibt im Feld
acBox.addEventListener('click', (ev) => {
  const li = ev.target.closest('.ac-o'); if (!li) return;
  acPick(Number(li.dataset.n), Date.now() - ac.touchAt < 1500 && matchMedia('(pointer: coarse)').matches);
});
$('editor').addEventListener('pointerdown', (ev) => { if (ac.open && !$('f-ac-wrap').contains(ev.target)) acClose(); });
$('editor').addEventListener('cancel', (ev) => { if (ac.open) { ev.preventDefault(); acClose(); } });
$('editor').addEventListener('close', acClose);
window.visualViewport?.addEventListener('resize', () => { if (ac.open) acFit(); });
// Sterne-Eingabe: nochmal auf denselben Stern tippen = keine Bewertung
(() => {
  const box = $('f-stars');
  for (let i = 1; i <= 5; i++) box.append(h('button', { type: 'button', class: 'star', 'aria-label': `${i} ${i === 1 ? 'Stern' : 'Sterne'}`, 'data-n': i }, '☆'));
  box.append(h('span', { class: 'st-lbl' }));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.star'); if (!b) return;
    const n = Number(b.dataset.n);
    setStars(Number(box.dataset.v) === n ? 0 : n);
  });
})();

// Filter-Sheet
function renderFilterSheet() {
  segButtons($('fi-status'), [{ id: 'alle', name: 'Alle' }, ...STATUS], 'st', view.status, (v) => { view.status = v; saveView(); render(); });
  segButtons($('fi-sort'), SORTS, 'so', view.sort, (v) => { view.sort = v; saveView(); render(); });
  const anb = [...new Set([...items.values()].flatMap(e => (displayInfo(e)?.info?.streaming || []).map(s => shortAnbieter(s.anbieter))))].sort(collator.compare);
  $('fi-anb-wrap').hidden = !anb.length;
  segButtons($('fi-anb'), [{ id: 'alle', name: 'Alle' }, ...anb.map(a => ({ id: a, name: a }))], 'an', view.anbieter, (v) => { view.anbieter = v; saveView(); render(); });
  $('fi-meine-wrap').hidden = !meineAnbieter.length;
  $('fi-meine').checked = !!view.meine;
}
$('filter-btn').addEventListener('click', () => { renderFilterSheet(); $('filters').showModal(); });
$('fi-meine').addEventListener('change', (e) => { view.meine = e.target.checked; saveView(); render(); });
$('fi-reset').addEventListener('click', () => { view.status = 'alle'; view.sort = 'neu'; view.anbieter = 'alle'; view.meine = false; saveView(); render(); renderFilterSheet(); });

// Menü
function openMenu() { renderKats(); updateMigrate(); renderBackups(); renderAnbieterSettings(); if (!$('menu').open) $('menu').showModal(); }
$('menu-btn').addEventListener('click', openMenu);
$('mn-kat-add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const inp = $('mn-kat-name');
  if (!str(inp.value, 40)) return;
  if (await addKat(inp.value)) { inp.value = ''; toast('Liste angelegt.'); }
});
$('mn-all').addEventListener('click', lookupAll);
$('mn-stop').addEventListener('click', () => { ai.stopAll = true; });
$('mn-export').addEventListener('click', exportJson);
$('mn-import').addEventListener('click', () => $('mn-file').click());
$('mn-file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  if (f.size > 5e6) return toast('Datei ist zu groß.');
  let obj;
  try { obj = JSON.parse(await f.text()); } catch { return toast('Datei ist kein gültiges JSON.'); }
  await importData(obj);
});
$('mn-migrate').addEventListener('click', async () => {
  const loc = readLocal();
  if (!loc || store?.kind !== 'online') return;
  if (!dataLoaded) return toast('Online-Liste wird noch geladen – bitte kurz warten.');
  if (await importData(loc, 'Der Gerätespeicher')) {
    if (await confirmBox('Übernommen. Die Kopie auf diesem Gerät jetzt entfernen?', 'Entfernen')) { localStorage.removeItem(LOCAL_KEY); updateMigrate(); }
  }
});

// ---------- Start ----------
render();
initStore();
initSample();
