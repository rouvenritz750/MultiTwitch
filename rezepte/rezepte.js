// Rezepte: persönliche Rezeptsammlung nach Kategorien, mit Portionenrechner, Kochmodus und Einkaufsliste.
// Speicher: online über claude.use("db") (Sammlung "rezepte", ein Dokument je Rezept, Doc-ID "r-<slug>"),
// sonst localStorage. Rezepte schreibt Claude auch von außen in die Sammlung – Format siehe FORMAT.md.
// Alles aus dem Speicher ist nicht vertrauenswürdig: wird normalisiert und nur als Text eingesetzt.
// Datensicherheit: Beim Laden wird nie in Rezepte geschrieben. Änderungen schreiben nur die geänderten
// Felder (update) – Felder, die diese Version nicht kennt, bleiben erhalten. Einmal am Tag eine Sicherung
// online in "rezepte/_sicherung_1…3" (rollierend) und auf dem Gerät (rezepte.sicherungen, 3 Tage).
// "Rezept aus Text": claude.use("sample") wandelt eingefügten Text in das Format um (nur auf Klick).

// ---------- Konstanten ----------
const COL = 'rezepte';
const LOCAL_KEY = 'rezepte.daten.v1';
const VIEW_KEY = 'rezepte.ansicht.v1';
const SHOP_KEY = 'rezepte.einkauf.v1';
const LOCAL_BACKUP_KEY = 'rezepte.sicherungen';
const LOAD_TIMEOUT = 10000;
const BACKUP_PREFIX = '_sicherung_';
const BACKUP_SLOTS = 3;
const BACKUP_MAX = 350000;
const ID_RE = /^[A-Za-z0-9-][A-Za-z0-9_-]{0,79}$/;

const KATS = [
  { id: 'fruehstueck', name: 'Frühstück', e: '🥐', a: ['fruhstuck', 'breakfast', 'brunch'] },
  { id: 'vorspeisen', name: 'Vorspeisen & Salate', e: '🥗', a: ['vorspeise', 'vorspeisen', 'salat', 'salate', 'vorspeisen salate'] },
  { id: 'suppen', name: 'Suppen', e: '🍲', a: ['suppe', 'eintopf', 'eintopfe', 'suppen eintopfe'] },
  { id: 'hauptgerichte', name: 'Hauptgerichte', e: '🍝', a: ['hauptgericht', 'hauptspeise', 'hauptspeisen', 'main'],
    sub: ['Fleisch', 'Geflügel', 'Fisch', 'Vegetarisch', 'Vegan', 'Nudeln', 'Reis'] },
  { id: 'beilagen', name: 'Beilagen', e: '🥔', a: ['beilage'] },
  { id: 'backen', name: 'Backen', e: '🍞', a: ['brot', 'brote', 'brotchen', 'brot brotchen', 'gebaeck', 'gebäck'], sub: ['Brot', 'Brötchen', 'Herzhaft'] },
  { id: 'kuchen', name: 'Kuchen & Torten', e: '🎂', a: ['kuchen', 'torte', 'torten', 'kekse', 'platzchen'], sub: ['Kuchen', 'Torten', 'Kekse & Plätzchen'] },
  { id: 'desserts', name: 'Desserts', e: '🍮', a: ['dessert', 'nachspeise', 'nachspeisen', 'nachtisch'] },
  { id: 'snacks', name: 'Snacks & Fingerfood', e: '🥨', a: ['snack', 'snacks', 'fingerfood'] },
  { id: 'getraenke', name: 'Getränke', e: '🍹', a: ['getrank', 'getranke', 'drinks', 'cocktails', 'cocktail', 'smoothie'] },
  { id: 'saucen', name: 'Saucen & Dips', e: '🫙', a: ['sauce', 'saucen', 'sosse', 'sossen', 'dip', 'dips', 'dressing'] },
  { id: 'grillen', name: 'Grillen', e: '🔥', a: ['grill', 'bbq'] },
  { id: 'sonstiges', name: 'Sonstiges', e: '📦', a: [] },
];
const SCHW = [
  { id: 'leicht', name: 'leicht' },
  { id: 'mittel', name: 'mittel' },
  { id: 'schwer', name: 'schwer' },
];
const UNITS = ['kg', 'g', 'mg', 'ml', 'cl', 'dl', 'l', 'EL', 'TL', 'Msp', 'Msp.', 'Prise', 'Prisen', 'Stk', 'Stk.', 'Stück', 'Dose', 'Dosen', 'Pck', 'Pck.', 'Päckchen', 'Pkg', 'Pkg.', 'Packung', 'Bund', 'Zehe', 'Zehen', 'Becher', 'Tasse', 'Tassen', 'Glas', 'Gläser', 'Scheibe', 'Scheiben', 'Zweig', 'Zweige', 'Handvoll', 'Blatt', 'Blätter', 'Spritzer', 'Schuss', 'Würfel', 'Stange', 'Stangen', 'Knolle', 'Kopf', 'Tropfen', 'Liter', 'Gramm', 'Kilo', 'cm'];
const METRIC = new Set(['kg', 'g', 'mg', 'ml', 'cl', 'dl', 'l', 'liter', 'gramm', 'kilo']);
const katOf = (id) => KATS.find(k => k.id === id) || KATS[KATS.length - 1];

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
const isObj = (o) => o != null && typeof o === 'object' && !Array.isArray(o);
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && isFinite(v) ? String(v) : '');
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localDay = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function fmtDate(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; }
function whenText(iso) {
  const day = localDay(iso), t = todayIso();
  if (!day) return '';
  const d = new Date(iso), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (day === t) return `heute, ${hm}`;
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (day === localDay(y.toISOString())) return `gestern, ${hm}`;
  return fmtDate(day);
}
function relDay(iso) {
  const d = Math.round((new Date(todayIso() + 'T12:00:00') - new Date(iso + 'T12:00:00')) / 864e5);
  if (d === 0) return 'heute';
  if (d === 1) return 'gestern';
  if (d < 0) return fmtDate(iso);
  if (d < 14) return `vor ${d} Tagen`;
  if (d < 60) return `vor ${Math.round(d / 7)} Wochen`;
  return fmtDate(iso);
}
// Vergleichsform: klein, ohne Akzente, nur Buchstaben/Ziffern
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ß/g, 'ss').replace(/&/g, ' und ').replace(/[^a-z0-9]+/g, ' ').trim();
function slug(s) {
  return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'rezept';
}
function httpsUrl(v) {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v.trim())) return null;
  try { const u = new URL(v.trim()); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; }
}
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

let toastTimer = 0;
function toast(msg, ms = 3200) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- Mengen ----------
const FRAC = { '½': .5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': .25, '¾': .75, '⅕': .2, '⅖': .4, '⅗': .6, '⅘': .8, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': .125, '⅜': .375, '⅝': .625, '⅞': .875 };
const FRAC_CH = Object.keys(FRAC).join('');
const NUM_SRC = `(?:\\d+(?:[.,]\\d+)?(?:\\s*[${FRAC_CH}]|\\s+\\d+\\/\\d+)?|\\d+\\/\\d+|[${FRAC_CH}])`;
const AMT_RE = new RegExp(`^(${NUM_SRC}(?:\\s*(?:-|–|bis)\\s*${NUM_SRC})?)\\s*`);
const UNIT_RE = new RegExp(`^(${[...UNITS].sort((a, b) => b.length - a.length).map(u => u.replace('.', '\\.')).join('|')})(?=[\\s,)]|$)\\.?\\s*`, 'i');

function parseNum(s) {
  s = String(s).trim();
  let m;
  if ((m = /^(\d+(?:[.,]\d+)?)?\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])$/.exec(s))) return (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + FRAC[m[2]];
  if ((m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s))) return +m[3] ? +m[1] + m[2] / m[3] : null;
  if ((m = /^(\d+)\/(\d+)$/.exec(s))) return +m[2] ? m[1] / m[2] : null;
  if (/^\d+(?:[.,]\d+)?$/.test(s)) return parseFloat(s.replace(',', '.'));
  return null;
}
// Menge → {a, b?} (Zahl oder Spanne) oder null, wenn nicht umrechenbar ("etwas", "nach Geschmack")
function parseAmount(v) {
  if (typeof v === 'number') return isFinite(v) && v > 0 ? { a: v } : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/\s+/g, ' ');
  if (!s) return null;
  const parts = s.split(/\s*(?:-|–|bis)\s*/);
  if (parts.length === 1) { const a = parseNum(s); return a != null && a > 0 ? { a } : null; }
  if (parts.length === 2) { const a = parseNum(parts[0]), b = parseNum(parts[1]); return a != null && b != null ? { a, b } : null; }
  return null;
}
const NICE = [[0, ''], [.125, '⅛'], [.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾'], [1, '']];
function fmtNum(n, unit) {
  const u = String(unit || '').toLowerCase().replace(/\.$/, '');
  if (METRIC.has(u)) {
    if (u === 'g' || u === 'ml' || u === 'gramm' || u === 'mg') {
      if (n >= 50) return String(Math.round(n / 5) * 5);
      if (n >= 10) return String(Math.round(n));
    }
    return String(Math.round(n * 100) / 100).replace('.', ',');
  }
  if (n < 20) {
    const w = Math.floor(n), f = n - w;
    for (const [v, ch] of NICE) if (Math.abs(f - v) < 0.04) {
      const whole = v === 1 ? w + 1 : w;
      return ch ? (whole ? whole + ch : ch) : String(whole);
    }
  }
  return String(Math.round(n * 10) / 10).replace('.', ',');
}
function fmtAmount(amt, unit, factor = 1) {
  if (!amt) return '';
  const a = fmtNum(amt.a * factor, unit);
  return amt.b != null ? `${a}–${fmtNum(amt.b * factor, unit)}` : a;
}
// "200 g Mehl" → {menge:"200", einheit:"g", name:"Mehl"}
function parseZutat(line, gruppe) {
  let s = String(line || '').trim().replace(/^[-•*·–]\s*/, '');
  const out = { menge: '', einheit: '', name: '', gruppe: gruppe || '' };
  const m = AMT_RE.exec(s);
  if (m && m[1] && s.length > m[0].length) {
    out.menge = m[1].trim();
    s = s.slice(m[0].length);
    const u = UNIT_RE.exec(s);
    if (u && s.length > u[0].length) { out.einheit = u[1]; s = s.slice(u[0].length); }
  }
  out.name = s.trim();
  if (!out.name) { out.name = String(line || '').trim(); out.menge = ''; out.einheit = ''; }
  return out;
}

// ---------- Datenmodell ----------
function katFrom(v) {
  const f = fold(v);
  if (!f) return 'sonstiges';
  const k = KATS.find(k => k.id === f || fold(k.name) === f || k.a.includes(f));
  return k ? k.id : 'sonstiges';
}
const numOrNull = (v, max = 100000) => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  return typeof n === 'number' && isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null;
};
function minutes(v) {
  if (typeof v === 'number') return numOrNull(v, 100000);
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase();
  let total = 0, hit = false, m;
  if ((m = /(\d+(?:[.,]\d+)?)\s*(?:std|h|stunde)/.exec(s))) { total += parseFloat(m[1].replace(',', '.')) * 60; hit = true; }
  if ((m = /(\d+)\s*(?:min|m\b)/.exec(s))) { total += +m[1]; hit = true; }
  if (!hit && /^\s*\d+(?:[.,]\d+)?\s*$/.test(s)) return numOrNull(s);
  return hit ? Math.round(total) : null;
}
function normZeit(z) {
  if (typeof z === 'number' || typeof z === 'string') { const g = minutes(z); return { vorbereitung: null, kochen: null, gesamt: g }; }
  if (!isObj(z)) return { vorbereitung: null, kochen: null, gesamt: null };
  const vorbereitung = minutes(z.vorbereitung ?? z.vorb), kochen = minutes(z.kochen ?? z.backen ?? z.garen);
  let gesamt = minutes(z.gesamt);
  if (gesamt == null && (vorbereitung != null || kochen != null)) gesamt = (vorbereitung || 0) + (kochen || 0);
  return { vorbereitung, kochen, gesamt };
}
function normZutaten(v) {
  const out = [];
  const add = (x, gruppe) => {
    if (out.length >= 200) return;
    if (typeof x === 'string' || typeof x === 'number') {
      const t = String(x).trim();
      if (!t) return;
      if (/:\s*$/.test(t) && t.length < 60) { gruppe = t.replace(/:\s*$/, ''); return gruppe; }
      out.push(parseZutat(t.slice(0, 300), gruppe));
    } else if (isObj(x)) {
      const name = str(x.name ?? x.zutat ?? x.text, 200);
      if (!name) return;
      const menge = typeof x.menge === 'number' && isFinite(x.menge) ? x.menge : str(x.menge, 30);
      out.push({ menge, einheit: str(x.einheit, 30), name, gruppe: str(x.gruppe, 60) || gruppe || '' });
    }
  };
  if (Array.isArray(v)) {
    let g = '';
    for (const x of v) {
      if (typeof x === 'string' && /:\s*$/.test(x.trim()) && x.trim().length < 60) { g = x.trim().replace(/:\s*$/, ''); continue; }
      add(x, g);
    }
  } else if (isObj(v)) { // { "Teig": [...], "Belag": [...] }
    for (const [g, list] of Object.entries(v)) for (const x of (Array.isArray(list) ? list : [list])) add(x, str(g, 60));
  } else if (typeof v === 'string') {
    let g = '';
    for (const line of v.split(/\n+/)) { const r = add(line, g); if (typeof r === 'string') g = r; }
  }
  return out;
}
function normSchritte(v) {
  let list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\n+/) : [];
  list = list.flatMap(x => typeof x === 'string' ? [x] : isObj(x) ? [str(x.text ?? x.schritt ?? x.beschreibung, 3000)] : []);
  return list.map(s => s.trim().replace(/^(?:schritt\s*)?\d{1,2}[.):]\s+/i, '').slice(0, 3000)).filter(Boolean).slice(0, 80);
}
function normListText(v, max) {
  if (Array.isArray(v)) return v.map(x => str(x, 1000)).filter(Boolean).join('\n').slice(0, max);
  return str(v, max);
}
function normRezept(d) {
  d = isObj(d) ? d : {};
  const port = d.portionen;
  const portN = typeof port === 'number' ? numOrNull(port, 1000) : typeof port === 'string' ? numOrNull((/^\s*(\d+(?:[.,]\d+)?)/.exec(port) || [])[1], 1000) : null;
  const tags = (Array.isArray(d.tags) ? d.tags : typeof d.tags === 'string' ? d.tags.split(',') : []).map(t => str(t, 40)).filter(Boolean).slice(0, 20);
  const bild = str(d.bild, 40);
  const schw = typeof d.schwierigkeit === 'string' ? d.schwierigkeit.trim().toLowerCase() : '';
  const gekocht = [...new Set((Array.isArray(d.gekocht) ? d.gekocht : []).map(x => typeof x === 'string' ? x.slice(0, 10) : '')
    .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort();
  const bw = typeof d.bewertung === 'number' ? Math.round(d.bewertung) : parseInt(d.bewertung, 10);
  const kat = katFrom(d.kategorie);
  return {
    titel: str(d.titel, 160) || '(ohne Titel)',
    kat,
    kategorieText: str(d.kategorie, 60),
    unterkategorie: str(d.unterkategorie, 40),
    portionen: portN && portN > 0 ? portN : null,
    portionenText: typeof port === 'string' && !/^\s*\d+(?:[.,]\d+)?\s*$/.test(port) ? str(port, 40) : '',
    zeit: normZeit(d.zeit),
    schwierigkeit: SCHW.some(s => s.id === schw) ? schw : null,
    zutaten: normZutaten(d.zutaten),
    schritte: normSchritte(d.schritte),
    tipps: normListText(d.tipps, 4000),
    tags,
    quelle: str(d.quelle, 500),
    bild: bild && [...bild].length <= 8 && !/^https?:/i.test(bild) ? bild : '',
    notiz: str(d.notiz, 4000),
    bewertung: bw >= 0 && bw <= 5 ? bw : 0,
    favorit: d.favorit === true,
    gekocht,
    erstellt: str(d.erstellt, 40),
    geaendert: str(d.geaendert, 40),
  };
}
const emojiOf = (r) => r.bild || katOf(r.kat).e;
const zeitText = (n) => n == null ? '' : n >= 60 ? `${Math.floor(n / 60)} Std${n % 60 ? ' ' + Math.round(n % 60) + ' Min' : ''}` : `${Math.round(n)} Min`;
const portText = (r, n = r.portionen) => r.portionenText && n === r.portionen ? r.portionenText : n ? `${fmtNum(n)} ${n === 1 ? 'Portion' : 'Portionen'}` : '';

// ---------- Zustand ----------
const items = new Map();       // id -> normalisiertes Rezept
const raws = new Map();        // id -> gespeichertes Dokument, unverändert
const rawSig = new Map();
const backups = new Map();     // _sicherung_* -> Dokument
let dataLoaded = false;
const view = Object.assign({ kat: 'alle', sub: '', fav: false, sort: 'name' },
  (() => { try { return JSON.parse(localStorage.getItem(VIEW_KEY)) || {}; } catch { return {}; } })(), { q: '' });
const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ kat: view.kat, sub: view.sub, fav: view.fav, sort: view.sort })); } catch { /* voll */ } };
const dstate = new Map();      // id -> { faktor/portionen, zutaten: Set, schritte: Set } (nur für diese Sitzung)
let curId = null;              // geöffnetes Rezept
let cookStep = 0;

// ---------- Speicher ----------
const queues = new Map();
function enqueue(key, fn) {
  const prev = queues.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  queues.set(key, next);
  next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => {});
  return next;
}
function readLocal() {
  try { const o = JSON.parse(localStorage.getItem(LOCAL_KEY)); return isObj(o) && isObj(o.rezepte) ? o : null; } catch { return null; }
}
function makeLocalStore(onData) {
  let state = readLocal() || { rezepte: {} };
  const emit = () => onData(new Map(Object.entries(state.rezepte)), new Map(), { loaded: true });
  const save = () => {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); }
    catch { throw { code: 'quota_exceeded' }; }
    emit();
  };
  addEventListener('storage', (e) => { if (e.key === LOCAL_KEY) { state = readLocal() || state; emit(); } });
  queueMicrotask(emit);
  return {
    kind: 'lokal',
    set: async (id, data) => { state.rezepte[id] = clone(data); save(); },
    update: async (id, patch) => {
      if (!state.rezepte[id]) throw { code: 'invalid_argument' };
      state.rezepte[id] = { ...state.rezepte[id], ...clone(patch) }; save();
    },
    remove: async (id) => { delete state.rezepte[id]; save(); },
  };
}
function makeOnlineStore(db, onData, onProblem) {
  const col = db.collection(COL);
  let timer = setTimeout(() => onProblem('timeout'), LOAD_TIMEOUT);
  col.onSnapshot((snap) => {
    const m = new Map(), bk = new Map();
    for (const d of snap.docs) {
      if (d.id.startsWith(BACKUP_PREFIX)) bk.set(d.id, d.data());
      else if (!d.id.startsWith('_')) m.set(d.id, d.data()); // "_…" = interne Dokumente
    }
    const loaded = !snap.metadata?.fromCache;
    if (loaded && timer) { clearTimeout(timer); timer = 0; onProblem(null); }
    onData(m, bk, { loaded });
  }, (err) => {
    if (timer) { clearTimeout(timer); timer = 0; }
    onProblem('error', err);
  });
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
    setRaw: (id, data) => run(() => col.doc(id).set(clone(data))),
  };
}

let store = null;
const write = (id, fn) => enqueue(id, fn).catch((e) => { reportWriteError(e); throw e; });
function reportWriteError(e) {
  const c = e?.code;
  if (c === 'quota_exceeded') toast('Speicher ist voll – bitte alte Rezepte löschen.');
  else if (c === 'invalid_argument') toast('Konnte nicht speichern (keine Schreibrechte oder Rezept fehlt).');
  else if (c === 'revoked' || c === 'not_granted') toast('Kein Zugriff mehr auf den Online-Speicher.');
  else toast('Speichern fehlgeschlagen – bitte nochmal versuchen.');
}
// Teil-Änderung an einem Rezept (nur diese Felder) + geaendert
const patchRezept = (id, patch) => write(id, () => store.update(id, { ...patch, geaendert: new Date().toISOString() }));

function onData(map, bk, meta) {
  if (meta.loaded) dataLoaded = true;
  for (const id of [...items.keys()]) if (!map.has(id)) { items.delete(id); raws.delete(id); rawSig.delete(id); }
  for (const [id, d] of map) {
    const sig = JSON.stringify(d);
    if (rawSig.get(id) === sig) continue;
    rawSig.set(id, sig); raws.set(id, d); items.set(id, normRezept(d));
  }
  if (bk) { backups.clear(); for (const [id, d] of bk) if (isObj(d)) backups.set(id, d); }
  render();
  if (curId) { if (items.has(curId)) renderDetail(); else if (dataLoaded) closeAll(); }
  else route();
  if ($('menu').open) renderBackups();
  if ($('shop').open) fillShopSelect();
  if (meta.loaded) { localDailyBackup(); autoBackup(); }
}

function setWhere(kind, text) { const w = $('where'); w.dataset.kind = kind; w.textContent = text; }
function showNotice(text) { const n = $('notice'); n.textContent = text || ''; n.hidden = !text; }
function startLocal(reason) {
  store = makeLocalStore(onData);
  setWhere('lokal', 'Nur auf diesem Gerät');
  $('mn-where').textContent = reason || 'Deine Rezepte liegen nur im Browser dieses Geräts. Mit Export/Import kannst du sie woanders hin mitnehmen.';
}
function startOnline(db) {
  items.clear(); raws.clear(); rawSig.clear(); dataLoaded = false;
  render();
  store = makeOnlineStore(db, onData, (p, err) => {
    if (p === 'timeout') showNotice('Online-Speicher antwortet gerade nicht – die Liste ist eventuell nicht aktuell.');
    else if (p === 'error') { showNotice('Online-Speicher ist nicht verfügbar. Änderungen können gerade nicht gespeichert werden.'); console.warn('db', err?.code); }
    else showNotice('');
  });
  setWhere('online', 'Online gespeichert');
  $('mn-where').textContent = 'Deine Rezepte sind online gespeichert und auf allen Geräten gleich. Claude kann neue Rezepte direkt hineinschreiben.';
  updateMigrate();
}
function updateMigrate() {
  const b = $('mn-migrate');
  const loc = store?.kind === 'online' ? readLocal() : null;
  const n = loc ? Object.keys(loc.rezepte).length : 0;
  b.hidden = !n;
  b.textContent = `${n} ${n === 1 ? 'Rezept' : 'Rezepte'} von diesem Gerät online übernehmen`;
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

// ---------- Liste ----------
function haystack(r) {
  return fold([r.titel, r.unterkategorie, ...r.tags, ...r.zutaten.map(z => z.name)].join(' '));
}
const hayCache = new WeakMap();
function matches(r) {
  if (view.fav && !r.favorit) return false;
  if (view.kat !== 'alle' && r.kat !== view.kat) return false;
  if (view.sub && fold(r.unterkategorie) !== fold(view.sub)) return false;
  const q = fold(view.q);
  if (!q) return true;
  let hay = hayCache.get(r);
  if (!hay) { hay = ' ' + haystack(r); hayCache.set(r, hay); }
  return q.split(' ').every(w => hay.includes(' ' + w) || (w.length > 2 && hay.includes(w)));
}
const lastCooked = (r) => r.gekocht[r.gekocht.length - 1] || '';
function sortList(list) {
  const byName = (a, b) => collator.compare(a[1].titel, b[1].titel);
  const s = view.sort;
  return list.sort((a, b) => {
    const x = a[1], y = b[1];
    if (s === 'neu') return (y.erstellt || y.geaendert || '').localeCompare(x.erstellt || x.geaendert || '') || byName(a, b);
    if (s === 'gekocht') return lastCooked(y).localeCompare(lastCooked(x)) || byName(a, b);
    if (s === 'bewertung') return y.bewertung - x.bewertung || (y.favorit - x.favorit) || byName(a, b);
    if (s === 'zeit') return (x.zeit.gesamt ?? 1e9) - (y.zeit.gesamt ?? 1e9) || byName(a, b);
    return byName(a, b);
  });
}
function starsText(n) { return n ? '★'.repeat(n) : ''; }
function cardEl(id, r) {
  const meta = [
    r.zeit.gesamt != null ? h('span', null, '⏱ ', zeitText(r.zeit.gesamt)) : null,
    r.portionen || r.portionenText ? h('span', null, '👥 ', r.portionenText || fmtNum(r.portionen)) : null,
    r.schwierigkeit ? h('span', { class: 'm-schw s-' + r.schwierigkeit, text: r.schwierigkeit }) : null,
    r.bewertung ? h('span', { class: 'm-stars', 'aria-label': `${r.bewertung} von 5 Sternen`, text: starsText(r.bewertung) }) : null,
  ].filter(Boolean);
  const sub = view.kat === 'alle' || !view.sub ? r.unterkategorie : '';
  return h('li', null, h('button', { type: 'button', class: 'card', 'data-id': id, onclick: () => openDetail(id) },
    h('span', { class: 'c-emo', 'aria-hidden': 'true', text: emojiOf(r) }),
    h('span', { class: 'c-tx' },
      h('span', { class: 'c-title', text: r.titel }),
      meta.length || sub ? h('span', { class: 'c-meta' }, sub ? h('span', { class: 'c-sub', text: sub }) : null, meta) : null),
    r.favorit ? h('span', { class: 'c-fav', 'aria-label': 'Favorit', text: '★' }) : null));
}
function render() {
  renderChips();
  const all = [...items.entries()];
  const list = sortList(all.filter(([, r]) => matches(r)));
  const groups = $('groups');
  const out = [];
  for (const k of KATS) {
    const g = list.filter(([, r]) => r.kat === k.id);
    if (!g.length) continue;
    out.push(h('section', { class: 'grp' },
      h('h2', { class: 'grp-h' }, h('span', { 'aria-hidden': 'true', text: k.e }), ' ', k.name, h('small', { text: String(g.length) })),
      h('ul', { class: 'list' }, g.map(([id, r]) => cardEl(id, r)))));
  }
  groups.replaceChildren(...out);
  const emp = $('empty');
  if (!all.length) {
    emp.replaceChildren(...(store?.kind === 'online' && !dataLoaded ? [h('p', { text: 'Rezepte werden geladen …' })] : [
      h('div', { class: 'e-emo', 'aria-hidden': 'true', text: '👩‍🍳' }),
      h('b', { text: 'Noch keine Rezepte' }),
      h('p', { text: 'Schick Claude im Chat ein Rezept (Text, Foto-Abschrift oder Link) – es erscheint dann hier.' }),
      h('p', { class: 'small', text: 'Oder leg unten mit „+ Neu“ selbst eins an.' }),
    ]));
    emp.hidden = false;
  } else if (!list.length) {
    emp.replaceChildren(h('b', { text: 'Nichts gefunden' }), h('p', { text: view.fav ? 'Keine Favoriten mit diesen Filtern.' : 'Probier einen anderen Suchbegriff oder eine andere Kategorie.' }),
      h('button', { type: 'button', class: 'btn', onclick: resetFilters }, 'Filter zurücksetzen'));
    emp.hidden = false;
  } else emp.hidden = true;
  $('summary').textContent = all.length && list.length !== all.length ? `${list.length} von ${all.length} Rezepten` : all.length ? `${all.length} ${all.length === 1 ? 'Rezept' : 'Rezepte'}` : '';
  $('fav-btn').setAttribute('aria-pressed', String(view.fav));
  $('sort').value = view.sort;
}
function resetFilters() { view.kat = 'alle'; view.sub = ''; view.fav = false; view.q = ''; $('q').value = ''; saveView(); render(); }
function renderChips() {
  const counts = new Map();
  for (const r of items.values()) if (!view.fav || r.favorit) counts.set(r.kat, (counts.get(r.kat) || 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const chip = (id, label, n, emo) => h('button', { type: 'button', class: 'chip', role: 'tab', 'aria-selected': String(view.kat === id), onclick: () => {
    view.kat = view.kat === id && id !== 'alle' ? 'alle' : id; view.sub = ''; saveView(); render(); scrollTo({ top: 0 });
  } }, emo ? h('span', { 'aria-hidden': 'true', text: emo }) : null, label, h('small', { text: String(n) }));
  const kats = KATS.filter(k => counts.get(k.id) || view.kat === k.id);
  $('chips').replaceChildren(chip('alle', 'Alle', total), ...kats.map(k => chip(k.id, k.name, counts.get(k.id) || 0, k.e)));
  // Unterkategorien der gewählten Kategorie
  const sb = $('subchips');
  if (view.kat === 'alle') { sb.hidden = true; return; }
  const subs = new Map();
  for (const r of items.values()) if (r.kat === view.kat && r.unterkategorie && (!view.fav || r.favorit)) {
    const f = fold(r.unterkategorie);
    if (!subs.has(f)) subs.set(f, { name: r.unterkategorie, n: 0 });
    subs.get(f).n++;
  }
  const order = (katOf(view.kat).sub || []).map(fold);
  const list = [...subs.values()].sort((a, b) => {
    const ia = order.indexOf(fold(a.name)), ib = order.indexOf(fold(b.name));
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || collator.compare(a.name, b.name);
  });
  sb.hidden = !list.length;
  const sc = (val, label, n) => h('button', { type: 'button', class: 'chip sm', role: 'tab', 'aria-selected': String(fold(view.sub) === fold(val)), onclick: () => { view.sub = fold(view.sub) === fold(val) ? '' : val; saveView(); render(); } },
    label, n != null ? h('small', { text: String(n) }) : null);
  sb.replaceChildren(sc('', 'Alle'), ...list.map(s => sc(s.name, s.name, s.n)));
}

// ---------- Navigation (Hash: #<id> = Rezept, #<id>/koch = Kochmodus) ----------
let pushed = 0;
function go(hash, replace = false) {
  try {
    const url = hash ? '#' + hash : location.pathname + location.search;
    if (replace) history.replaceState(null, '', url); else { history.pushState(null, '', url); pushed++; }
  } catch { /* in manchen Rahmen nicht erlaubt */ fakeHash = hash; }
  route();
}
let fakeHash = null;
const curHash = () => fakeHash != null ? fakeHash : decodeURIComponent(location.hash.slice(1));
function back() {
  if (pushed > 0 && fakeHash == null) { pushed--; history.back(); }
  else {
    const hsh = curHash();
    go(hsh.endsWith('/koch') ? hsh.slice(0, -5) : '', true);
  }
}
function route() {
  const hsh = curHash();
  const [id, sub] = hsh.split('/');
  if (id && items.has(id)) {
    if (curId !== id) { curId = id; cookStep = 0; $('detail').hidden = false; document.body.classList.add('no-scroll'); renderDetail(); $('d-body').scrollTop = 0; $('detail').scrollTop = 0; }
    if (sub === 'koch') openCook(); else closeCook();
  } else if (!id || dataLoaded || store?.kind === 'lokal') closeAll(false);
}
function closeAll(resetHash = true) {
  closeCook();
  if (curId) { $('detail').hidden = true; document.body.classList.remove('no-scroll'); const id = curId; curId = null; const c = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`); c?.focus({ preventScroll: true }); }
  if (resetHash && curHash()) go('', true);
}
addEventListener('popstate', () => { if (pushed > 0) pushed--; route(); });
addEventListener('hashchange', () => route());
function openDetail(id) { go(id); }

// ---------- Detail ----------
function st(id) {
  if (!dstate.has(id)) dstate.set(id, { faktor: 1, zut: new Set(), schr: new Set() });
  return dstate.get(id);
}
function factorOf(r, s) { return s.faktor; }
function zutatText(z, factor = 1) {
  const amt = parseAmount(z.menge);
  const m = amt ? fmtAmount(amt, z.einheit, factor) : str(z.menge, 30);
  return { menge: [m, z.einheit].filter(Boolean).join(' '), name: z.name };
}
function zutatenGroups(r) {
  const groups = [];
  for (const [i, z] of r.zutaten.entries()) {
    const g = z.gruppe || '';
    let grp = groups.find(x => x.name === g);
    if (!grp) { grp = { name: g, list: [] }; groups.push(grp); }
    grp.list.push([i, z]);
  }
  return groups;
}
function starInput(value, onPick) {
  const wrap = h('div', { class: 'stars-in', role: 'radiogroup', 'aria-label': 'Bewertung' });
  for (let n = 1; n <= 5; n++) wrap.append(h('button', { type: 'button', class: 'star' + (n <= value ? ' on' : ''), role: 'radio', 'aria-checked': String(n === value), 'aria-label': `${n} ${n === 1 ? 'Stern' : 'Sterne'}`,
    onclick: () => onPick(n === value ? 0 : n) }, '★'));
  return wrap;
}
function renderDetail() {
  const id = curId, r = items.get(id);
  if (!r) return;
  const s = st(id);
  const k = katOf(r.kat);
  const f = factorOf(r, s);
  $('d-fav').setAttribute('aria-pressed', String(r.favorit));
  $('d-fav').title = r.favorit ? 'Favorit entfernen' : 'Als Favorit merken';

  const z = r.zeit;
  const facts = [
    z.vorbereitung != null ? ['Vorbereitung', zeitText(z.vorbereitung)] : null,
    z.kochen != null ? ['Kochen/Backen', zeitText(z.kochen)] : null,
    z.gesamt != null ? ['Gesamt', zeitText(z.gesamt)] : null,
    r.schwierigkeit ? ['Schwierigkeit', r.schwierigkeit] : null,
  ].filter(Boolean);
  const cooked = r.gekocht.length;
  const today = r.gekocht.includes(todayIso());

  // Portionen-Rechner
  const n = r.portionen ? r.portionen * f : null;
  const stepP = () => {
    if (r.portionen) { const cur = r.portionen * s.faktor; return cur < 2 ? 0.5 : 1; }
    return 0.5;
  };
  const setF = (dir) => {
    if (r.portionen) {
      const cur = r.portionen * s.faktor, step = stepP();
      let next = dir > 0 ? (cur < 1 ? 1 : Math.floor(cur / step + 1e-9) * step + step) : (cur <= 1 ? 0.5 : Math.ceil(cur / step - 1e-9) * step - step);
      if (dir < 0 && cur > 1 && next < 1) next = 1;
      next = Math.max(0.5, Math.min(200, next));
      s.faktor = next / r.portionen;
    } else s.faktor = Math.max(0.5, Math.min(20, s.faktor + dir * 0.5));
    renderDetail();
  };
  const changed = Math.abs(f - 1) > 1e-9;
  const calc = h('div', { class: 'calc' },
    h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Weniger Portionen', onclick: () => setF(-1), disabled: (r.portionen ? r.portionen * f <= 0.5 : f <= 0.5) || null }, '−'),
    h('span', { class: 'calc-v', 'aria-live': 'polite' }, r.portionen ? portText(r, n) : `Menge × ${fmtNum(f)}`),
    h('button', { type: 'button', class: 'ibtn', 'aria-label': 'Mehr Portionen', onclick: () => setF(1) }, '+'),
    changed ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { s.faktor = 1; renderDetail(); } }, 'zurück') : null);

  const zutGroups = zutatenGroups(r);
  const zutEl = r.zutaten.length ? zutGroups.map(g => [
    g.name ? h('h4', { class: 'zg', text: g.name }) : null,
    h('ul', { class: 'zut' }, g.list.map(([i, zz]) => {
      const t = zutatText(zz, f);
      const on = s.zut.has(i);
      return h('li', null, h('label', { class: 'zrow' + (on ? ' done' : '') },
        h('input', { type: 'checkbox', checked: on || null, onchange: (e) => { e.target.checked ? s.zut.add(i) : s.zut.delete(i); e.target.closest('.zrow').classList.toggle('done', e.target.checked); } }),
        h('span', { class: 'zm', text: t.menge }), h('span', { class: 'zn', text: t.name })));
    })),
  ]) : h('p', { class: 'hint', text: 'Keine Zutaten eingetragen.' });

  const schrEl = r.schritte.length ? h('ol', { class: 'steps' }, r.schritte.map((tx, i) => {
    const on = s.schr.has(i);
    return h('li', null, h('button', { type: 'button', class: 'step' + (on ? ' done' : ''), 'aria-pressed': String(on), onclick: (e) => {
      on ? s.schr.delete(i) : s.schr.add(i); renderDetail();
    } }, h('span', { class: 'sn', text: String(i + 1) }), h('span', { class: 'stx', text: tx })));
  })) : h('p', { class: 'hint', text: 'Keine Schritte eingetragen.' });

  const q = r.quelle, url = httpsUrl(q);
  const body = h('div', { class: 'd-wrap' },
    h('div', { class: 'd-hero' },
      h('div', { class: 'd-emo', 'aria-hidden': 'true', text: emojiOf(r) }),
      h('div', { class: 'd-ht' },
        h('div', { class: 'd-kat' }, h('button', { type: 'button', class: 'bd kat', onclick: () => { view.kat = r.kat; view.sub = ''; saveView(); render(); back(); } }, `${k.e} ${k.name}`),
          r.unterkategorie ? h('span', { class: 'bd', text: r.unterkategorie }) : null),
        h('h2', { id: 'd-title', text: r.titel }),
        facts.length ? h('dl', { class: 'facts' }, facts.map(([a, b]) => h('div', null, h('dt', { text: a }), h('dd', { text: b })))) : null,
        r.tags.length ? h('p', { class: 'tags' }, r.tags.map(t => h('button', { type: 'button', class: 'tag', onclick: () => { view.q = t; $('q').value = t; view.kat = 'alle'; view.sub = ''; render(); back(); } }, '#' + t))) : null)),
    h('div', { class: 'd-acts' },
      r.schritte.length ? h('button', { type: 'button', class: 'btn pri', onclick: () => { cookStep = Math.max(0, [...Array(r.schritte.length).keys()].find(i => !s.schr.has(i)) ?? 0); go(id + '/koch'); } }, '▶ Kochmodus') : null,
      h('button', { type: 'button', class: 'btn' + (today ? ' on' : ''), onclick: () => toggleCooked(id) }, today ? '✓ Heute gekocht' : 'Heute gekocht'),
      r.zutaten.length ? h('button', { type: 'button', class: 'btn', onclick: () => addToShop(id, f) }, '🛒 Auf die Einkaufsliste') : null),
    h('div', { class: 'd-rate' },
      starInput(r.bewertung, (v) => patchRezept(id, { bewertung: v }).catch(() => {})),
      h('span', { class: 'hint' }, cooked ? `${cooked}× gekocht · zuletzt ${relDay(lastCooked(r))}` : 'Noch nicht gekocht')),
    h('div', { class: 'd-cols' },
      h('section', { class: 'd-sec d-zut' },
        h('div', { class: 'sec-h' }, h('h3', { text: 'Zutaten' }), r.zutaten.length ? calc : null),
        r.zutaten.length && !r.portionen && !changed ? h('p', { class: 'hint small', text: 'Keine Portionenzahl hinterlegt – Mengen lassen sich trotzdem vervielfachen.' }) : null,
        zutEl,
        s.zut.size ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { s.zut.clear(); renderDetail(); } }, 'Haken entfernen') : null),
      h('section', { class: 'd-sec d-schr' },
        h('div', { class: 'sec-h' }, h('h3', { text: 'Zubereitung' }), s.schr.size ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { s.schr.clear(); renderDetail(); } }, 'alle zurücksetzen') : null),
        schrEl)),
    r.tipps ? h('section', { class: 'd-sec tipps' }, h('h3', { text: '💡 Tipps' }), h('p', { class: 'pre', text: r.tipps })) : null,
    h('section', { class: 'd-sec' },
      h('div', { class: 'sec-h' }, h('h3', { text: 'Eigene Notiz' }), h('button', { type: 'button', class: 'linkbtn', onclick: () => openNote(id) }, r.notiz ? 'Bearbeiten' : '+ Notiz')),
      r.notiz ? h('p', { class: 'pre note', text: r.notiz }) : h('p', { class: 'hint', text: 'Was du beim nächsten Mal anders machen willst …' })),
    q ? h('p', { class: 'src' }, 'Quelle: ', url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: q.length > 70 ? q.slice(0, 67) + '…' : q }) : q) : null,
    cooked ? h('details', { class: 'src hist' }, h('summary', null, `Gekocht am (${cooked})`), h('p', { text: r.gekocht.slice().reverse().map(fmtDate).join(' · ') })) : null,
  );
  $('d-body').replaceChildren(body);
  if (!$('cook').hidden) renderCook();
}
async function toggleCooked(id) {
  const r = items.get(id);
  if (!r) return;
  const t = todayIso();
  const has = r.gekocht.includes(t);
  const next = has ? r.gekocht.filter(x => x !== t) : [...r.gekocht, t];
  try { await patchRezept(id, { gekocht: next }); toast(has ? 'Eintrag für heute entfernt.' : 'Als heute gekocht eingetragen. Guten Appetit!'); } catch { /* gemeldet */ }
}
function openNote(id) {
  const r = items.get(id);
  $('nt-text').value = r?.notiz || '';
  $('note').dataset.id = id;
  $('note').showModal();
  setTimeout(() => $('nt-text').focus(), 50);
}
$('nt-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('note').dataset.id;
  const v = $('nt-text').value.trim().slice(0, 4000);
  $('note').close();
  if (!items.has(id) || v === items.get(id).notiz) return;
  try { await patchRezept(id, { notiz: v }); toast('Notiz gespeichert.'); } catch { /* gemeldet */ }
});

// ---------- Kochmodus ----------
let wake = null;
async function lockScreen() {
  const w = $('ck-wake');
  if (!('wakeLock' in navigator)) { w.textContent = 'Tipp: Bildschirm-Sperre in den Einstellungen verlängern – dieser Browser kann den Bildschirm nicht wach halten.'; return; }
  try {
    wake = await navigator.wakeLock.request('screen');
    w.textContent = '☀ Bildschirm bleibt an';
    wake.addEventListener?.('release', () => { wake = null; });
  } catch { w.textContent = 'Bildschirm bleibt hier evtl. nicht automatisch an.'; }
}
function unlockScreen() { try { wake?.release(); } catch { /* egal */ } wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('cook').hidden && !wake) lockScreen(); });
function openCook() {
  const r = items.get(curId);
  if (!r || !r.schritte.length) return;
  if ($('cook').hidden) {
    $('cook').hidden = false;
    document.body.classList.add('cooking');
    lockScreen();
    $('cook').focus({ preventScroll: true });
  }
  renderCook();
}
function closeCook() {
  if ($('cook').hidden) return;
  $('cook').hidden = true;
  document.body.classList.remove('cooking');
  unlockScreen();
}
function renderCook() {
  const r = items.get(curId);
  if (!r) return;
  const nS = r.schritte.length;
  cookStep = Math.max(0, Math.min(nS, cookStep));
  const fin = cookStep >= nS;
  $('ck-title').textContent = r.titel;
  $('ck-pos').textContent = fin ? 'Fertig!' : `Schritt ${cookStep + 1} von ${nS}`;
  $('ck-prog').style.width = `${Math.round((Math.min(cookStep + (fin ? 0 : 1), nS) / nS) * 100)}%`;
  const s = st(curId), f = s.faktor;
  const box = $('ck-step');
  if (fin) {
    const today = r.gekocht.includes(todayIso());
    box.replaceChildren(h('div', { class: 'ck-fin' },
      h('div', { class: 'e-emo', text: '🎉' }), h('p', { text: 'Fertig – guten Appetit!' }),
      today ? h('p', { class: 'hint', text: '✓ Heute als gekocht eingetragen.' })
        : h('button', { type: 'button', class: 'btn pri', onclick: () => toggleCooked(curId) }, 'Heute gekocht eintragen'),
      h('button', { type: 'button', class: 'btn', onclick: back }, 'Kochmodus beenden')));
  } else {
    const tx = r.schritte[cookStep];
    // Zutaten, die in diesem Schritt vorkommen
    const hits = r.zutaten.filter(z => { const w = fold(z.name).split(' ').filter(x => x.length > 3); return w.length && w.some(x => fold(tx).includes(x)); }).slice(0, 8);
    box.replaceChildren(h('div', { class: 'ck-num', text: String(cookStep + 1) }), h('p', { class: 'ck-tx', text: tx }),
      hits.length ? h('ul', { class: 'ck-hits' }, hits.map(z => { const t = zutatText(z, f); return h('li', null, h('b', { text: t.menge }), ' ', t.name); })) : null);
  }
  $('ck-prev').disabled = cookStep === 0;
  $('ck-next').disabled = fin;
  $('ck-next').textContent = cookStep === nS - 1 ? '✓' : '▶';
  const zb = $('ck-zut');
  if (!zb.hidden) zb.replaceChildren(h('ul', null, r.zutaten.map(z => { const t = zutatText(z, f); return h('li', null, h('b', { text: t.menge }), ' ', t.name); })));
}
function cookMove(d) {
  const r = items.get(curId);
  if (!r) return;
  const before = cookStep;
  cookStep = Math.max(0, Math.min(r.schritte.length, cookStep + d));
  if (d > 0 && before < r.schritte.length) st(curId).schr.add(before);
  if (cookStep !== before) { renderCook(); renderDetail(); }
}
$('ck-prev').addEventListener('click', () => cookMove(-1));
$('ck-next').addEventListener('click', () => cookMove(1));
$('ck-close').addEventListener('click', back);
$('ck-zut-btn').addEventListener('click', () => { const z = $('ck-zut'); z.hidden = !z.hidden; $('ck-zut-btn').setAttribute('aria-expanded', String(!z.hidden)); renderCook(); });
(() => { // Wischen im Kochmodus
  let x0 = null, y0 = 0;
  const el = $('ck-step');
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) cookMove(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (!$('cook').hidden) {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); cookMove(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); cookMove(-1); }
    else if (e.key === 'Escape') back();
  } else if (curId && e.key === 'Escape') back();
});

// ---------- Editor ----------
let editing = null; // { id, init: {feld: wert} }
function zutatenToText(list) {
  const lines = []; let g = '';
  for (const z of list) {
    if ((z.gruppe || '') !== g) { g = z.gruppe || ''; if (g) lines.push(g + ':'); }
    lines.push([str(z.menge, 30), z.einheit, z.name].filter(Boolean).join(' '));
  }
  return lines.join('\n');
}
function textToZutaten(text) {
  const out = []; let g = '';
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    if (/:$/.test(t) && t.length < 60) { g = t.slice(0, -1).trim(); continue; }
    const z = parseZutat(t, g);
    const o = { name: z.name };
    if (z.menge) { const n = parseNum(z.menge); o.menge = n != null && /^\d+(?:[.,]\d+)?$/.test(z.menge) ? n : z.menge; }
    if (z.einheit) o.einheit = z.einheit;
    if (g) o.gruppe = g;
    out.push(o);
  }
  return out;
}
const textToSchritte = (text) => text.split('\n').map(s => s.trim().replace(/^(?:schritt\s*)?\d{1,2}[.):]\s+/i, '')).filter(Boolean);
function segButtons(box, defs, current) {
  box.replaceChildren(...defs.map(d => h('button', { type: 'button', class: 'sg', 'data-v': d.id, 'aria-pressed': String(d.id === current),
    onclick: (e) => { const on = e.currentTarget.getAttribute('aria-pressed') === 'true'; for (const x of box.children) x.setAttribute('aria-pressed', 'false'); if (!on) e.currentTarget.setAttribute('aria-pressed', 'true'); } }, d.name)));
}
function fillUkat() {
  const k = katOf($('f-kat').value);
  $('f-ukat-list').replaceChildren(...(k.sub || []).map(s => h('option', { value: s })));
  $('f-ukat').placeholder = k.sub ? k.sub.slice(0, 3).join(', ') + ' …' : 'optional';
}
function formValues() {
  return {
    titel: $('f-titel').value.trim(), bild: $('f-bild').value.trim(), kat: $('f-kat').value, ukat: $('f-ukat').value.trim(),
    port: $('f-port').value.trim(), vorb: $('f-vorb').value, koch: $('f-koch').value, ges: $('f-ges').value,
    schw: $('f-schw').querySelector('[aria-pressed="true"]')?.dataset.v || '',
    zut: $('f-zut').value.trim(), schr: $('f-schr').value.trim(), tipps: $('f-tipps').value.trim(),
    tags: $('f-tags').value.trim(), quelle: $('f-quelle').value.trim(), notiz: $('f-notiz').value.trim(),
  };
}
function openEditor(id = null, preset = null) {
  const r = id ? items.get(id) : preset ? normRezept(preset) : null;
  editing = { id, preset };
  $('ed-h').textContent = id ? 'Rezept bearbeiten' : 'Neues Rezept';
  $('ed-del').hidden = !id;
  $('f-kat').replaceChildren(...KATS.map(k => h('option', { value: k.id, text: `${k.e} ${k.name}` })));
  $('f-kat').value = r ? r.kat : (view.kat !== 'alle' ? view.kat : 'hauptgerichte');
  fillUkat();
  $('f-titel').value = r?.titel && r.titel !== '(ohne Titel)' ? r.titel : '';
  $('f-bild').value = r?.bild || '';
  $('f-ukat').value = r?.unterkategorie || (view.kat === $('f-kat').value && view.sub ? view.sub : '');
  $('f-port').value = r ? (r.portionenText || (r.portionen ? String(r.portionen).replace('.', ',') : '')) : '';
  $('f-vorb').value = r?.zeit.vorbereitung ?? '';
  $('f-koch').value = r?.zeit.kochen ?? '';
  const sum = (r?.zeit.vorbereitung || 0) + (r?.zeit.kochen || 0);
  $('f-ges').value = r?.zeit.gesamt != null && r.zeit.gesamt !== sum ? r.zeit.gesamt : '';
  segButtons($('f-schw'), SCHW, r?.schwierigkeit || '');
  $('f-zut').value = r ? zutatenToText(r.zutaten) : '';
  $('f-schr').value = r ? r.schritte.join('\n') : '';
  $('f-tipps').value = r?.tipps || '';
  $('f-tags').value = r ? r.tags.join(', ') : '';
  $('f-quelle').value = r?.quelle || '';
  $('f-notiz').value = r?.notiz || '';
  $('f-more').open = !!(r && (r.tipps || r.tags.length || r.quelle || r.notiz));
  editing.init = formValues();
  $('editor').showModal();
  if (!id) setTimeout(() => $('f-titel').focus(), 60);
}
$('f-kat').addEventListener('change', fillUkat);
function buildPatch(v, init, full) {
  const p = {};
  const ch = (k) => full || v[k] !== init[k];
  if (ch('titel')) p.titel = v.titel;
  if (ch('bild')) p.bild = v.bild;
  if (ch('kat')) p.kategorie = katOf(v.kat).name;
  if (ch('ukat')) p.unterkategorie = v.ukat;
  if (ch('port')) { const n = /^\d+(?:[.,]\d+)?$/.test(v.port) ? parseFloat(v.port.replace(',', '.')) : null; p.portionen = n ?? (v.port || null); }
  if (ch('vorb') || ch('koch') || ch('ges')) {
    const num = (x) => x === '' ? null : Math.max(0, Math.round(Number(x)) || 0);
    const z = {}; const a = num(v.vorb), b = num(v.koch), g = num(v.ges);
    if (a != null) z.vorbereitung = a;
    if (b != null) z.kochen = b;
    if (g != null) z.gesamt = g; else if (a != null || b != null) z.gesamt = (a || 0) + (b || 0);
    p.zeit = z;
  }
  if (ch('schw')) p.schwierigkeit = v.schw || null;
  if (ch('zut')) p.zutaten = textToZutaten(v.zut);
  if (ch('schr')) p.schritte = textToSchritte(v.schr);
  if (ch('tipps')) p.tipps = v.tipps;
  if (ch('tags')) p.tags = v.tags.split(',').map(t => t.trim()).filter(Boolean).slice(0, 20);
  if (ch('quelle')) p.quelle = v.quelle;
  if (ch('notiz')) p.notiz = v.notiz;
  // leere optionale Felder beim Neuanlegen weglassen
  if (full) for (const k of Object.keys(p)) if (p[k] === '' || p[k] == null || (Array.isArray(p[k]) && !p[k].length && k !== 'zutaten' && k !== 'schritte')) delete p[k];
  return p;
}
function uniqueId(titel) {
  const base = 'r-' + slug(titel);
  let id = base, i = 2;
  while (items.has(id) || raws.has(id)) id = `${base}-${i++}`;
  return id;
}
async function saveEditor() {
  const v = formValues();
  if (!v.titel) { toast('Bitte einen Titel eingeben.'); $('f-titel').focus(); return; }
  const btn = $('ed-save'); btn.disabled = true;
  try {
    if (editing.id) {
      const p = buildPatch(v, editing.init, false);
      if (Object.keys(p).length) { await patchRezept(editing.id, p); toast('Gespeichert.'); }
      $('editor').close();
    } else {
      const id = uniqueId(v.titel);
      const now = new Date().toISOString();
      const extra = editing.preset ? (({ bewertung, favorit, gekocht }) => ({ bewertung, favorit, gekocht }))(editing.preset) : {};
      for (const k of Object.keys(extra)) if (extra[k] == null) delete extra[k];
      const doc = { ...buildPatch(v, editing.init, true), ...extra, erstellt: now, geaendert: now };
      await write(id, () => store.set(id, doc));
      $('editor').close();
      if ($('aitext').open) $('aitext').close();
      toast('Rezept angelegt.');
      setTimeout(() => openDetail(id), 50);
    }
  } catch { /* gemeldet */ } finally { btn.disabled = false; }
}
$('ed-form').addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });
$('ed-del').addEventListener('click', async () => {
  const id = editing?.id, r = items.get(id);
  if (!r) return;
  if (!await confirmBox(`„${r.titel}“ wirklich löschen? Das lässt sich nur über eine Sicherung zurückholen.`, 'Löschen', true)) return;
  try {
    await write(id, () => store.remove(id));
    $('editor').close();
    toast('Rezept gelöscht.');
    if (curId === id) closeAll();
  } catch { /* gemeldet */ }
});
async function editorDirtyClose() {
  if (!editing) return true;
  const v = formValues();
  const dirty = Object.keys(v).some(k => v[k] !== editing.init[k]);
  return !dirty || await confirmBox('Änderungen verwerfen?', 'Verwerfen', true);
}
$('editor').addEventListener('cancel', async (e) => { e.preventDefault(); if (await editorDirtyClose()) $('editor').close(); });

// ---------- Einkaufsliste (nur auf diesem Gerät) ----------
function readShop() {
  try { const a = JSON.parse(localStorage.getItem(SHOP_KEY)); return Array.isArray(a) ? a.filter(isObj) : []; } catch { return []; }
}
let shop = readShop();
function saveShop() {
  try { localStorage.setItem(SHOP_KEY, JSON.stringify(shop)); } catch { toast('Einkaufsliste konnte nicht gespeichert werden.'); }
  renderShopBadge();
}
const shopKey = (name, einheit) => fold(name) + '|' + String(einheit || '').toLowerCase().replace(/\.$/, '');
function shopAdd({ menge, einheit, name }, quelle) {
  const k = shopKey(name, einheit);
  const amt = typeof menge === 'number' ? { a: menge } : parseAmount(menge);
  const ex = shop.find(x => !x.erledigt && x.k === k);
  if (ex && (ex.n != null || !ex.mText) && (amt?.b == null)) {
    if (ex.n != null && amt) ex.n = Math.round((ex.n + amt.a) * 1000) / 1000;
    else if (ex.n == null && !ex.mText && amt) ex.n = amt.a;
    if (quelle && !ex.q.includes(quelle)) ex.q.push(quelle);
    return;
  }
  shop.push({ k, n: amt && amt.b == null ? amt.a : null, mText: amt?.b != null ? `${fmtAmount(amt, einheit)}` : (amt ? '' : str(menge, 30)), einheit: einheit || '', name, q: quelle ? [quelle] : [], erledigt: false });
}
function addToShop(id, factor = 1) {
  const r = items.get(id);
  if (!r) return;
  for (const z of r.zutaten) {
    const amt = parseAmount(z.menge);
    shopAdd({ menge: amt && amt.b == null ? amt.a * factor : amt ? fmtAmount(amt, z.einheit, factor) : z.menge, einheit: z.einheit, name: z.name }, r.titel);
  }
  saveShop();
  toast(`${r.zutaten.length} Zutaten auf der Einkaufsliste.`);
  if ($('shop').open) renderShop();
}
const shopLine = (x) => [x.n != null ? fmtNum(x.n, x.einheit) : x.mText, x.einheit, x.name].filter(Boolean).join(' ');
function renderShopBadge() {
  const n = shop.filter(x => !x.erledigt).length;
  $('shop-n').hidden = !n; $('shop-n').textContent = String(n);
}
function fillShopSelect() {
  const sel = $('sp-rez');
  const list = [...items.entries()].filter(([, r]) => r.zutaten.length).sort((a, b) => collator.compare(a[1].titel, b[1].titel));
  sel.replaceChildren(h('option', { value: '', text: list.length ? '+ Zutaten eines Rezepts hinzufügen …' : 'Noch keine Rezepte mit Zutaten' }),
    ...list.map(([id, r]) => h('option', { value: id, text: `${emojiOf(r)} ${r.titel}` })));
  sel.disabled = !list.length;
}
function renderShop() {
  const ul = $('sp-list');
  const open = shop.map((x, i) => [x, i]).filter(([x]) => !x.erledigt), done = shop.map((x, i) => [x, i]).filter(([x]) => x.erledigt);
  const row = ([x, i]) => h('li', null, h('label', { class: 'sp-row' + (x.erledigt ? ' done' : '') },
    h('input', { type: 'checkbox', checked: x.erledigt || null, onchange: () => { x.erledigt = !x.erledigt; saveShop(); renderShop(); } }),
    h('span', { class: 'sp-tx' }, h('span', { text: shopLine(x) }), x.q.length ? h('small', { text: x.q.join(', ') }) : null)),
    h('button', { type: 'button', class: 'x', 'aria-label': `${x.name} entfernen`, onclick: () => { shop.splice(i, 1); saveShop(); renderShop(); } }, '×'));
  ul.replaceChildren(...open.map(row), ...(done.length ? [h('li', { class: 'sp-sep', text: `Erledigt (${done.length})` })] : []), ...done.map(row));
  $('sp-empty').hidden = !!shop.length;
  const src = [...new Set(shop.flatMap(x => x.q))];
  $('sp-src').textContent = src.length ? `Aus: ${src.join(', ')}` : '';
  $('sp-copy-btn').disabled = !open.length;
  $('sp-done').disabled = !done.length;
  $('sp-clear').disabled = !shop.length;
}
function openShop() { shop = readShop(); fillShopSelect(); $('sp-copy').hidden = true; renderShop(); $('shop').showModal(); }
$('shop-btn').addEventListener('click', openShop);
$('sp-rez').addEventListener('change', (e) => { const id = e.target.value; e.target.value = ''; if (id) addToShop(id); });
$('sp-add').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = $('sp-text').value.trim();
  if (!t) return;
  const z = parseZutat(t);
  shopAdd({ menge: z.menge, einheit: z.einheit, name: z.name }, '');
  $('sp-text').value = '';
  saveShop(); renderShop();
});
$('sp-done').addEventListener('click', () => { shop = shop.filter(x => !x.erledigt); saveShop(); renderShop(); });
$('sp-clear').addEventListener('click', async () => {
  if (!await confirmBox('Ganze Einkaufsliste leeren?', 'Leeren', true)) return;
  shop = []; saveShop(); renderShop();
});
$('sp-copy-btn').addEventListener('click', () => {
  const text = shop.filter(x => !x.erledigt).map(x => '• ' + shopLine(x)).join('\n');
  copyText(text, $('sp-copy'), 'Einkaufsliste kopiert.');
});
addEventListener('storage', (e) => { if (e.key === SHOP_KEY) { shop = readShop(); renderShopBadge(); if ($('shop').open) renderShop(); } });

async function copyText(text, fallbackBox, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    fallbackBox.hidden = true;
    toast(okMsg);
  } catch {
    // Zwischenablage gesperrt (z. B. im Rahmen): Text zum Markieren zeigen
    fallbackBox.value = text; fallbackBox.hidden = false;
    fallbackBox.focus(); fallbackBox.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    toast(ok ? okMsg : 'Text ist markiert – jetzt kopieren.');
  }
}

// ---------- Rezept aus Text (claude.use("sample")) ----------
const ai = { sample: null, web: false, busy: false, result: null };
async function initSample() {
  const s = await use('sample');
  if (!s || typeof s !== 'function') return;
  try { const lim = await s.limits?.(); ai.web = !!lim?.webSearch; } catch { ai.web = false; }
  ai.sample = s;
  $('ai-btn').hidden = false;
}
const AI_SCHEMA = `{
  "titel": "Spaghetti Carbonara",
  "kategorie": "Hauptgerichte",
  "unterkategorie": "Nudeln",
  "portionen": 4,
  "zeit": { "vorbereitung": 10, "kochen": 15, "gesamt": 25 },
  "schwierigkeit": "leicht",
  "zutaten": [ { "menge": 400, "einheit": "g", "name": "Spaghetti", "gruppe": null } ],
  "schritte": [ "Nudeln in reichlich Salzwasser bissfest kochen." ],
  "tipps": "kurzer Text oder null",
  "tags": [ "italienisch", "schnell" ],
  "quelle": "Name oder URL oder null",
  "bild": "🍝"
}`;
function aiPrompt(text, isLink) {
  return `Wandle das folgende Rezept in genau dieses JSON-Format um. Antworte NUR mit einem einzigen JSON-Objekt, ohne Text davor oder danach und ohne Markdown.
${AI_SCHEMA}

Regeln:
- "kategorie" ist genau eine von: ${KATS.map(k => k.name).join(', ')}.
- "unterkategorie" nur bei Hauptgerichten: ${katOf('hauptgerichte').sub.join(', ')} – sonst null oder eine kurze passende Angabe.
- Zeiten in Minuten als Zahlen; unbekannt: null. "schwierigkeit": "leicht", "mittel", "schwer" oder null.
- Zutaten einzeln; "menge" als Zahl (z. B. 0.5) oder kurzer Text ("1-2", "etwas"), "einheit" kurz (g, kg, ml, l, EL, TL, Prise, Stück, Dose, Bund, Zehe …) oder null. Zwischenüberschriften wie „Für den Teig“ als "gruppe".
- "schritte": klare Arbeitsschritte ohne Nummerierung.
- "bild": ein einzelnes passendes Essens-Emoji.
- Alles auf Deutsch. Nichts erfinden, was nicht im Text steht (außer Kategorie, Tags und Emoji). Fehlt etwas: null.
${isLink ? '- Der Text ist ein Link: rufe die Seite auf und übernimm das Rezept von dort; "quelle" ist der Link.\n' : ''}
Rezept:
"""
${text}
"""`;
}
function parseAiAnswer(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { const o = JSON.parse(t.slice(a, b + 1)); return isObj(o) && str(o.titel) ? o : null; } catch { return null; }
}
function cleanAiDoc(o) {
  const r = normRezept(o);
  const doc = {
    titel: r.titel, kategorie: katOf(r.kat).name,
    zutaten: r.zutaten.map(z => { const x = { name: z.name }; if (z.menge !== '' && z.menge != null) x.menge = z.menge; if (z.einheit) x.einheit = z.einheit; if (z.gruppe) x.gruppe = z.gruppe; return x; }),
    schritte: r.schritte,
  };
  if (r.unterkategorie) doc.unterkategorie = r.unterkategorie;
  if (r.portionen) doc.portionen = r.portionen; else if (r.portionenText) doc.portionen = r.portionenText;
  const z = {}; for (const k of ['vorbereitung', 'kochen', 'gesamt']) if (r.zeit[k] != null) z[k] = r.zeit[k];
  if (Object.keys(z).length) doc.zeit = z;
  if (r.schwierigkeit) doc.schwierigkeit = r.schwierigkeit;
  if (r.tipps) doc.tipps = r.tipps;
  if (r.tags.length) doc.tags = r.tags;
  if (r.quelle) doc.quelle = r.quelle;
  if (r.bild) doc.bild = r.bild;
  return doc;
}
function aiReset() {
  ai.result = null;
  $('ai-prev').hidden = true; $('ai-save').hidden = true; $('ai-edit').hidden = true; $('ai-go').hidden = false;
  $('ai-state').textContent = '';
  $('ai-in').rows = 9;
}
function aiPreview(doc) {
  const r = normRezept(doc), k = katOf(r.kat);
  $('ai-prev').replaceChildren(
    h('div', { class: 'ap-h' }, h('span', { class: 'c-emo', text: emojiOf(r) }), h('div', null, h('b', { text: r.titel }), h('small', { text: [`${k.e} ${k.name}`, r.unterkategorie, r.zeit.gesamt != null ? zeitText(r.zeit.gesamt) : '', portText(r)].filter(Boolean).join(' · ') }))),
    h('h4', { text: `Zutaten (${r.zutaten.length})` }),
    h('ul', { class: 'ap-l' }, r.zutaten.slice(0, 40).map(z => { const t = zutatText(z); return h('li', null, h('b', { text: t.menge }), ' ', t.name); })),
    h('h4', { text: `Schritte (${r.schritte.length})` }),
    h('ol', { class: 'ap-l' }, r.schritte.slice(0, 30).map(s => h('li', { text: s }))));
  $('ai-prev').hidden = false;
  $('ai-in').rows = 3;
}
async function aiConvert() {
  const text = $('ai-in').value.trim();
  if (!ai.sample || ai.busy) return;
  if (text.length < 20 && !httpsUrl(text)) { toast('Bitte einen Rezepttext einfügen.'); return; }
  const isLink = !!httpsUrl(text) && !/\s/.test(text);
  if (isLink && !ai.web) { $('ai-state').textContent = 'Links kann ich hier nicht öffnen – bitte den Rezepttext einfügen (oder den Link Claude im Chat schicken).'; return; }
  ai.busy = true; $('ai-go').disabled = true; $('ai-state').textContent = 'Claude liest das Rezept …';
  try {
    const res = await ai.sample(aiPrompt(text.slice(0, 20000), isLink), isLink ? { webSearch: true, modelTier: 'default' } : { modelTier: 'default' });
    const o = parseAiAnswer(res?.text);
    if (!o) { $('ai-state').textContent = 'Die Antwort war nicht lesbar – bitte nochmal versuchen.'; return; }
    ai.result = cleanAiDoc(o);
    aiPreview(ai.result);
    $('ai-state').textContent = 'Vorschau – passt alles? Dann speichern, sonst bearbeiten.';
    $('ai-go').hidden = true; $('ai-save').hidden = false; $('ai-edit').hidden = false;
  } catch (err) {
    const c = err?.code;
    if (c === 'not_granted' || c === 'capability_disabled' || c === 'capability_removed') { ai.sample = null; $('ai-btn').hidden = true; $('aitext').close(); toast('„Rezept aus Text“ ist hier nicht verfügbar.'); }
    else if (c === 'rate_limited') $('ai-state').textContent = 'Zu viele Anfragen – bitte in einer Minute nochmal versuchen.';
    else $('ai-state').textContent = 'Umwandeln hat nicht geklappt – bitte nochmal versuchen.';
  } finally { ai.busy = false; $('ai-go').disabled = false; }
}
$('ai-btn').addEventListener('click', () => { aiReset(); $('aitext').showModal(); setTimeout(() => $('ai-in').focus(), 60); });
$('ai-go').addEventListener('click', aiConvert);
$('ai-in').addEventListener('input', () => { if (ai.result) aiReset(); });
$('ai-edit').addEventListener('click', () => { if (ai.result) { const d = ai.result; $('aitext').close(); openEditor(null, d); } });
$('ai-save').addEventListener('click', async () => {
  if (!ai.result) return;
  const now = new Date().toISOString();
  const id = uniqueId(ai.result.titel);
  try {
    await write(id, () => store.set(id, { ...ai.result, erstellt: now, geaendert: now }));
    $('aitext').close(); $('ai-in').value = ''; aiReset();
    toast('Rezept gespeichert.');
    setTimeout(() => openDetail(id), 50);
  } catch { /* gemeldet */ }
});

// ---------- Sicherungen ----------
function backupList() {
  return [...backups.entries()].filter(([id]) => new RegExp('^' + BACKUP_PREFIX + '\\d+$').test(id)).map(([id, d]) => ({
    id, erstellt: str(d.erstellt, 40), anzahl: Number.isInteger(d.anzahl) ? d.anzahl : 0, teile: Number.isInteger(d.teile) && d.teile > 0 ? d.teile : 1,
  })).filter(b => b.erstellt && !isNaN(new Date(b.erstellt))).sort((a, b) => b.erstellt.localeCompare(a.erstellt));
}
function backupDocs(entries) {
  const erstellt = new Date().toISOString();
  const list = entries.map(([id, d]) => ({ ...clone(d), id }));
  const chunks = []; let cur = [], size = 0;
  for (const e of list) {
    const s = JSON.stringify(e).length + 1;
    if (cur.length && size + s > BACKUP_MAX) { chunks.push(cur); cur = []; size = 0; }
    cur.push(e); size += s;
  }
  chunks.push(cur);
  return chunks.map((c, i) => i ? { erstellt, teil: i + 1, rezepte: c } : { erstellt, anzahl: list.length, teile: chunks.length, rezepte: c });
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
      const byAge = list.filter(b => slots.includes(b.id)).sort((a, b) => a.erstellt.localeCompare(b.erstellt));
      const max = Math.max(...byAge.map(b => b.anzahl));
      const keepBig = entries.length < max && byAge.filter(b => b.anzahl === max).length === 1;
      slot = (byAge.find(b => !(keepBig && b.anzahl === max)) || byAge[0]).id;
    }
    const docs = backupDocs(entries);
    for (let i = docs.length - 1; i >= 0; i--) await store.setRaw(i ? `${slot}_t${i + 1}` : slot, docs[i]);
  } catch (e) { console.warn('Sicherung nicht möglich:', e?.code || e?.message || e); }
  finally { backupBusy = false; }
}
function backupEntries(id) {
  const main = backups.get(id);
  if (!main) return null;
  const out = [...(Array.isArray(main.rezepte) ? main.rezepte : [])];
  const n = Number.isInteger(main.teile) ? main.teile : 1;
  for (let t = 2; t <= n; t++) {
    const p = backups.get(`${id}_t${t}`);
    if (!p || p.erstellt !== main.erstellt || !Array.isArray(p.rezepte)) return null;
    out.push(...p.rezepte);
  }
  return out;
}
// Gerät: eine Kopie pro Tag (die ersten Daten des Tages), die letzten 3 Tage
function readLocalBackups() {
  try { const a = JSON.parse(localStorage.getItem(LOCAL_BACKUP_KEY)); return Array.isArray(a) ? a.filter(x => isObj(x) && Array.isArray(x.rezepte) && x.tag) : []; } catch { return []; }
}
function localDailyBackup() {
  if (!raws.size) return;
  const today = todayIso();
  let list = readLocalBackups();
  if (list.some(b => b.tag === today)) return;
  list = [{ tag: today, erstellt: new Date().toISOString(), quelle: store?.kind || '', rezepte: [...raws].map(([id, d]) => ({ ...d, id })) }, ...list].slice(0, 3);
  while (list.length) {
    try { localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(list)); break; } catch { list.pop(); }
  }
}
const sameDoc = (a, b) => JSON.stringify(normRezept(a)) === JSON.stringify(normRezept(b));
async function restoreFrom(list, label) {
  if (!store) return;
  if (store.kind === 'online' && !dataLoaded) return toast('Rezepte werden noch geladen – bitte kurz warten.');
  if (!list) return toast('Diese Sicherung ist unvollständig und kann nicht genutzt werden.');
  const missing = [], changed = [];
  for (const raw of list) {
    if (!isObj(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id) || raw.id.startsWith('_')) continue;
    const { id, ...fields } = raw;
    if (!raws.has(id)) missing.push([id, fields]);
    else if (!sameDoc(raws.get(id), fields)) changed.push([id, fields]);
  }
  if (!missing.length && !changed.length) return toast('Deine Rezepte enthalten schon alles aus dieser Sicherung.');
  let n = 0, m = 0;
  if (missing.length && await confirmBox(`${missing.length} ${missing.length === 1 ? 'fehlendes Rezept' : 'fehlende Rezepte'} aus der Sicherung (${label}) zurückholen? Vorhandene bleiben, wie sie sind.`, 'Wiederherstellen')) {
    for (const [id, d] of missing) { try { await write(id, () => store.set(id, d)); n++; } catch { break; } }
  }
  if (changed.length && await confirmBox(`${changed.length} ${changed.length === 1 ? 'Rezept wurde' : 'Rezepte wurden'} seit der Sicherung geändert. Auf den Stand der Sicherung zurücksetzen?`, 'Zurücksetzen', true)) {
    for (const [id, d] of changed) { try { await write(id, () => store.update(id, d)); m++; } catch { break; } }
  }
  if (n || m) toast(`${n} zurückgeholt${m ? `, ${m} zurückgesetzt` : ''}.`);
  renderBackups();
}
function renderBackups() {
  const ul = $('mn-bk'), list = backupList();
  const rows = list.map(b => h('li', { class: 'bk-row' },
    h('span', null, h('b', { text: 'Online · ' + whenText(b.erstellt) }), h('small', { text: ` · ${b.anzahl} ${b.anzahl === 1 ? 'Rezept' : 'Rezepte'}` })),
    h('button', { type: 'button', class: 'btn sm', onclick: () => restoreFrom(backupEntries(b.id), whenText(b.erstellt)) }, 'Wiederherstellen')));
  for (const loc of readLocalBackups()) rows.push(h('li', { class: 'bk-row' },
    h('span', null, h('b', { text: 'Gerät · ' + whenText(loc.erstellt) }), h('small', { text: ` · ${loc.rezepte.length} Rezepte` })),
    h('button', { type: 'button', class: 'btn sm', onclick: () => restoreFrom(loc.rezepte, 'Gerät, ' + fmtDate(loc.tag)) }, 'Wiederherstellen')));
  ul.replaceChildren(...rows);
  ul.hidden = !rows.length;
  const last = list[0]?.erstellt || '';
  $('mn-bk-last').textContent = store?.kind === 'online'
    ? (last ? `Letzte Online-Sicherung: ${whenText(last)}` : (dataLoaded ? (raws.size ? 'Die erste Sicherung wird gleich angelegt.' : 'Noch nichts zu sichern.') : 'Lade …'))
    : (rows.length ? '' : 'Noch keine Sicherung – sie entsteht, sobald es Rezepte gibt.');
}

// ---------- Export / Import ----------
const exportData = () => ({ format: 'rezepte', version: 1, exportiert: new Date().toISOString(), rezepte: [...raws.entries()].map(([id, d]) => ({ ...d, id })) });
$('mn-copy').addEventListener('click', () => copyText(JSON.stringify(exportData(), null, 2), $('mn-copybox'), `${raws.size} Rezepte als JSON kopiert.`));
$('mn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `rezepte-${todayIso()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(`${raws.size} Rezepte exportiert.`);
});
async function importData(obj, label = 'Datei') {
  const list = Array.isArray(obj?.rezepte) ? obj.rezepte : isObj(obj?.rezepte) ? Object.entries(obj.rezepte).map(([id, e]) => ({ id, ...e })) : Array.isArray(obj) ? obj : null;
  if (!list) { toast(`${label} enthält keine Rezepte.`); return false; }
  const valid = list.filter(x => isObj(x) && str(x.titel));
  if (!valid.length) { toast(`${label} enthält keine Rezepte.`); return false; }
  if (!await confirmBox(`${valid.length} Rezepte übernehmen? Gleiche Rezepte werden ersetzt.`, 'Übernehmen')) return false;
  let n = 0;
  for (const raw of valid) {
    const { id: rid, ...fields } = raw;
    const id = typeof rid === 'string' && ID_RE.test(rid) && !rid.startsWith('_') ? rid : uniqueId(fields.titel);
    try { await write(id, () => store.set(id, fields)); n++; } catch { break; }
  }
  toast(`${n} Rezepte übernommen.`);
  return true;
}
$('mn-import').addEventListener('click', () => $('mn-file').click());
$('mn-file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  if (f.size > 8e6) return toast('Datei ist zu groß.');
  let obj;
  try { obj = JSON.parse(await f.text()); } catch { return toast('Datei ist kein gültiges JSON.'); }
  await importData(obj);
});
$('mn-migrate').addEventListener('click', async () => {
  const loc = readLocal();
  if (!loc || store?.kind !== 'online') return;
  if (!dataLoaded) return toast('Online-Rezepte werden noch geladen – bitte kurz warten.');
  if (await importData(loc, 'Der Gerätespeicher') && await confirmBox('Übernommen. Die Kopie auf diesem Gerät jetzt entfernen?', 'Entfernen')) {
    localStorage.removeItem(LOCAL_KEY); updateMigrate();
  }
});

// ---------- Rückfrage ----------
function confirmBox(msg, yes = 'OK', danger = false) {
  const d = $('confirm');
  $('cf-msg').textContent = msg;
  const y = $('cf-yes'), n = $('cf-no');
  y.textContent = yes; y.classList.toggle('danger', danger); y.classList.toggle('pri', !danger);
  return new Promise((resolve) => {
    const done = (v) => { y.onclick = n.onclick = null; d.onclose = null; if (d.open) d.close(); resolve(v); };
    y.onclick = () => done(true); n.onclick = () => done(false);
    d.onclose = () => { if (!d.open) done(false); };
    d.showModal(); n.focus();
  });
}

// ---------- Ereignisse ----------
let qTimer = 0;
$('q').addEventListener('input', (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { view.q = e.target.value; render(); }, 120); });
$('fav-btn').addEventListener('click', () => { view.fav = !view.fav; saveView(); render(); });
$('sort').addEventListener('change', (e) => { view.sort = e.target.value; saveView(); render(); });
$('add-btn').addEventListener('click', () => openEditor());
$('menu-btn').addEventListener('click', () => { updateMigrate(); renderBackups(); $('mn-copybox').hidden = true; $('menu').showModal(); });
$('d-back').addEventListener('click', back);
$('d-edit').addEventListener('click', () => curId && openEditor(curId));
$('d-fav').addEventListener('click', () => { const r = items.get(curId); if (r) patchRezept(curId, { favorit: !r.favorit }).then(() => toast(r.favorit ? 'Kein Favorit mehr.' : 'Als Favorit gemerkt ★')).catch(() => {}); });
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-close]')) { if (d.id === 'editor' && !await editorDirtyClose()) return; d.close(); }
    else if (e.target === d && d.id !== 'editor' && d.id !== 'confirm') d.close(); // Tippen auf den Hintergrund
  });
}

// ---------- Start ----------
renderShopBadge();
render();
initStore();
initSample();
