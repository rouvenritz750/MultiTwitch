// Aufträge an Claude: Postfach im 3D-Druck-Tool.
// Gespeichert online über claude.use("db"), Sammlung "druckauftraege", ein Dokument pro Auftrag:
//   id  a-<zeitstempel>-<zufall>
//   { projekt: '<projekt-id>' | 'neu', teil: '<Anzeigename>' | '', datei: '<pfad>' | '', art: 'neu'|'aendern'|'frage'|'sonstiges',
//     text, status: 'offen'|'in_arbeit'|'erledigt'|'rueckfrage', erstellt (ISO), geaendert (ISO),
//     antwort?, version?, nachtrag? }
// Claude liest die Sammlung, arbeitet offene Aufträge ab und trägt status, antwort und version ein.
// Bei "rueckfrage" antwortet der Nutzer mit `nachtrag` (wird angehängt), der Status geht zurück auf "offen".
// Ohne claude.use (z. B. im Fenster des Hubs) gibt es bewusst keinen lokalen Ersatz: lokal gespeicherte
// Aufträge könnte Claude nicht lesen.

import { PROJEKTE } from './projekte.js';

const COL = 'druckauftraege';
const LOAD_TIMEOUT = 10000;
const ARTEN = { neu: 'Neues Teil erstellen', aendern: 'Teil ändern', frage: 'Frage', sonstiges: 'Sonstiges' };
const STATUS = { offen: 'offen', in_arbeit: 'in Arbeit', erledigt: 'erledigt', rueckfrage: 'Rückfrage' };
const NEU = 'neu';

const $ = (id) => document.getElementById(id);
const use = (name) => (window.claude?.use ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r('__timeout'), ms))]);
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const newId = () => `a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const fmtDate = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const projTitle = (id) => (id === NEU ? 'Neues Projekt' : PROJEKTE.find((p) => p.id === id)?.title || str(id) || '–');
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------- Zustand ----------
let col = null;          // db-Sammlung oder null
let ready = false;       // erster Stand vom Server da
let orders = new Map();  // id -> Daten
let editId = null;       // Auftrag, der gerade bearbeitet wird
let busy = false;

// ---------- Oberfläche ----------
const sheet = $('auf-sheet');
const form = $('auf-form');
const fProj = $('auf-proj'), fTeil = $('auf-teil'), fArt = $('auf-art'), fText = $('auf-text');
const fSend = $('auf-send'), fCancel = $('auf-cancel'), fMsg = $('auf-msg');
let lastFocus = null;

function fillProjects() {
  fProj.textContent = '';
  for (const p of PROJEKTE) fProj.appendChild(new Option(p.title, p.id));
  fProj.appendChild(new Option('Neues Projekt', NEU));
}
function fillParts(selFile = '') {
  const p = PROJEKTE.find((x) => x.id === fProj.value);
  fTeil.textContent = '';
  fTeil.appendChild(new Option(p ? 'ganzes Projekt / kein bestimmtes Teil' : '–', ''));
  for (const f of p?.files || []) fTeil.appendChild(new Option(f.name, f.file));
  fTeil.value = [...fTeil.options].some((o) => o.value === selFile) ? selFile : '';
  fTeil.disabled = !p || !col;
  $('auf-teil-wrap').hidden = !p;
}
fProj.addEventListener('change', () => fillParts());

// Projekt/Teil aus der aktuellen Ansicht vorauswählen
function preselect() {
  const s = window.druck?.state;
  const pid = s && PROJEKTE.some((p) => p.id === s.project) ? s.project : PROJEKTE[0]?.id || NEU;
  fProj.value = pid;
  fillParts(s?.file || '');
}

function resetForm() {
  editId = null;
  form.reset();
  fArt.value = 'aendern';
  preselect();
  fSend.textContent = 'Senden';
  fCancel.hidden = true;
  $('auf-form-title').textContent = 'Neuer Auftrag';
}

function setEnabled(on, msg) {
  for (const x of form.elements) x.disabled = !on;
  if (on) fTeil.disabled = !PROJEKTE.some((p) => p.id === fProj.value);
  showMsg(msg || '', !on);
}
function showMsg(text, warn) {
  fMsg.textContent = text;
  fMsg.hidden = !text;
  fMsg.classList.toggle('warn', !!warn);
}

// how: 'neu' = Formular, 'liste' = zur Liste, 'kopf' = oben; offene Rückfragen werden immer angesprungen
function open(how = 'neu') {
  if (!sheet.hidden) return;
  lastFocus = document.activeElement;
  if (!editId) preselect();
  sheet.hidden = false;
  document.body.classList.add('sheet-open');
  const body = sheet.querySelector('.sheet-body');
  body.scrollTop = 0;
  const frage = document.querySelector('#auf-list .st-rueckfrage');
  const target = how === 'neu' ? null : frage || (how === 'liste' && orders.size ? $('auf-list-h') : null);
  if (target) body.scrollTop = target.offsetTop - 8;
  (how === 'neu' && !fText.disabled ? fText : $('auf-close')).focus({ preventScroll: true });
}
function close() {
  if (sheet.hidden) return;
  sheet.hidden = true;
  document.body.classList.remove('sheet-open');
  lastFocus?.focus?.({ preventScroll: true });
}
for (const b of document.querySelectorAll('[data-auftrag]')) b.addEventListener('click', () => open(b.dataset.auftrag));
$('auf-close').addEventListener('click', close);
sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) close(); });

// ---------- Senden / Bearbeiten ----------
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!col || busy) return;
  const text = fText.value.trim();
  if (!text) { showMsg('Bitte beschreibe kurz, was ich tun soll.', true); fText.focus(); return; }
  const projekt = fProj.value;
  const datei = fTeil.disabled ? '' : fTeil.value;
  const teil = datei ? PROJEKTE.find((p) => p.id === projekt)?.files.find((f) => f.file === datei)?.name || '' : '';
  const now = new Date().toISOString();
  const data = { projekt, teil, datei, art: fArt.value, text };
  busy = true; fSend.disabled = true;
  try {
    if (editId) {
      const cur = orders.get(editId);
      if (!cur || cur.status !== 'offen') { showMsg('Der Auftrag ist schon in Arbeit und kann nicht mehr geändert werden.', true); return; }
      await col.doc(editId).update({ ...data, geaendert: now });
      resetForm();
      showMsg('Änderung gespeichert.');
    } else {
      await col.doc(newId()).set({ ...data, status: 'offen', erstellt: now, geaendert: now });
      resetForm();
      showMsg('Auftrag gesendet. Schreib im Chat „Aufträge abarbeiten“, dann lege ich los.');
    }
  } catch (err) {
    console.warn('Auftrag speichern fehlgeschlagen', err);
    showMsg('Speichern hat nicht geklappt. Bitte noch einmal versuchen.', true);
  } finally {
    busy = false; fSend.disabled = !col;
  }
});
fCancel.addEventListener('click', () => { resetForm(); showMsg(''); });

function startEdit(id) {
  const o = orders.get(id);
  if (!o || o.status !== 'offen') return;
  editId = id;
  fProj.value = PROJEKTE.some((p) => p.id === o.projekt) ? o.projekt : NEU;
  fillParts(str(o.datei));
  fArt.value = ARTEN[o.art] ? o.art : 'sonstiges';
  fText.value = str(o.text);
  fSend.textContent = 'Änderung speichern';
  fCancel.hidden = false;
  $('auf-form-title').textContent = 'Auftrag bearbeiten';
  showMsg('');
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  fText.focus({ preventScroll: true });
}

async function remove(id) {
  const o = orders.get(id);
  if (!o || o.status !== 'offen' || !col) return;
  if (!confirm('Diesen Auftrag zurückziehen?')) return;
  try {
    await col.doc(id).delete();
    if (editId === id) resetForm();
  } catch (err) { console.warn('Auftrag löschen fehlgeschlagen', err); showMsg('Zurückziehen hat nicht geklappt.', true); }
}

async function reply(id, ta, btn) {
  const o = orders.get(id);
  const t = ta.value.trim();
  if (!o || !t || !col) { ta.focus(); return; }
  btn.disabled = true;
  const stamp = fmtDate(new Date().toISOString());
  const nachtrag = (str(o.nachtrag) ? str(o.nachtrag) + '\n\n' : '') + `[${stamp}] ${t}`;
  try {
    await col.doc(id).update({ nachtrag, status: 'offen', geaendert: new Date().toISOString() });
  } catch (err) {
    console.warn('Antwort speichern fehlgeschlagen', err);
    btn.disabled = false;
    showMsg('Antwort konnte nicht gespeichert werden.', true);
  }
}

// ---------- Liste ----------
function render() {
  const list = $('auf-list');
  // angefangene Antworten auf Rückfragen über das Neuzeichnen retten
  const drafts = new Map([...list.querySelectorAll('textarea')].map((t) => [t.id, t.value]));
  const focused = document.activeElement?.closest?.('#auf-list') ? document.activeElement.id : null;
  list.textContent = '';
  const items = [...orders.entries()].sort((a, b) => str(b[1].erstellt).localeCompare(str(a[1].erstellt)));
  $('auf-empty').hidden = !ready || items.length > 0;
  for (const [id, o] of items) list.appendChild(card(id, o));
  for (const t of list.querySelectorAll('textarea')) if (drafts.has(t.id)) t.value = drafts.get(t.id);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  // Zusammenfassung in Kopf und Seitenleiste
  const n = (s) => items.filter(([, o]) => o.status === s).length;
  const offen = n('offen') + n('in_arbeit'), frage = n('rueckfrage');
  const badge = $('auf-badge');
  badge.textContent = frage ? String(frage) : '';
  badge.hidden = !frage;
  badge.title = frage ? `${frage} Rückfrage${frage === 1 ? '' : 'n'}` : '';
  const parts = [];
  if (!col) parts.push('Nur in der Kommandozentrale als ganze Seite verfügbar.');
  else if (!ready) parts.push('Lade …');
  else {
    if (frage) parts.push(`${frage} Rückfrage${frage === 1 ? '' : 'n'} an dich`);
    if (offen) parts.push(`${offen} offen / in Arbeit`);
    if (!parts.length) parts.push(items.length ? `${items.length} erledigt` : 'Noch keine Aufträge.');
  }
  $('auf-summary').textContent = parts.join(' · ');
}

function card(id, o) {
  const st = STATUS[o.status] ? o.status : 'offen';
  const li = el('li', `auf st-${st}`);
  li.dataset.id = id;
  const r1 = el('div', 'auf-r1');
  r1.appendChild(el('span', `auf-st st-${st}`, STATUS[st]));
  r1.appendChild(el('span', 'auf-art', ARTEN[o.art] || ARTEN.sonstiges));
  r1.appendChild(el('span', 'auf-date', fmtDate(o.erstellt)));
  li.appendChild(r1);
  li.appendChild(el('div', 'auf-proj', projTitle(o.projekt) + (str(o.teil) ? ` · ${str(o.teil)}` : '')));
  li.appendChild(el('p', 'auf-text', str(o.text)));
  if (str(o.nachtrag)) {
    const n = el('div', 'auf-block auf-nach');
    n.appendChild(el('b', null, 'Deine Antwort'));
    n.appendChild(el('p', null, str(o.nachtrag)));
    li.appendChild(n);
  }
  if (str(o.antwort) || str(o.version)) {
    const a = el('div', 'auf-block auf-ant');
    const h = el('b', null, 'Claude');
    if (str(o.version)) h.appendChild(el('span', 'auf-ver', str(o.version)));
    a.appendChild(h);
    if (str(o.antwort)) a.appendChild(el('p', null, str(o.antwort)));
    li.appendChild(a);
  }
  if (st === 'rueckfrage' && col) {
    const box = el('div', 'auf-reply');
    const lab = el('label', 'auf-lbl', 'Deine Antwort auf die Rückfrage');
    const ta = el('textarea');
    ta.rows = 3; ta.id = `auf-r-${id}`; lab.htmlFor = ta.id;
    ta.placeholder = 'Antwort schreiben …';
    const btn = el('button', 'btn pri', 'Antwort senden');
    btn.type = 'button';
    btn.addEventListener('click', () => reply(id, ta, btn));
    box.append(lab, ta, btn);
    li.appendChild(box);
  }
  if (st === 'offen' && col) {
    const row = el('div', 'row auf-act');
    const b1 = el('button', 'btn', 'Bearbeiten'); b1.type = 'button';
    b1.addEventListener('click', () => startEdit(id));
    const b2 = el('button', 'btn', 'Zurückziehen'); b2.type = 'button';
    b2.addEventListener('click', () => remove(id));
    row.append(b1, b2);
    li.appendChild(row);
  }
  return li;
}

// ---------- Verbindung ----------
function subscribe(db) {
  try { col = db.collection(COL); } catch (err) { console.warn('db.collection fehlgeschlagen', err); col = null; return offline('Online-Speicher nicht erreichbar.'); }
  setEnabled(true);
  let timer = setTimeout(() => { timer = 0; if (!ready) showMsg('Der Online-Speicher antwortet gerade nicht. Aufträge erscheinen, sobald er erreichbar ist.', true); }, LOAD_TIMEOUT);
  col.onSnapshot((snap) => {
    const m = new Map();
    for (const d of snap.docs) {
      if (d.id.startsWith('_')) continue;
      const v = d.data();
      if (v && typeof v === 'object') m.set(d.id, v);
    }
    orders = m;
    const loaded = !snap.metadata?.fromCache;
    if (loaded && !ready) {
      ready = true;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (fMsg.classList.contains('warn')) showMsg('');
    }
    if (editId && orders.get(editId)?.status !== 'offen') { resetForm(); showMsg('Der Auftrag wird schon bearbeitet – Änderungen sind nicht mehr möglich.', true); }
    render();
  }, (err) => {
    if (timer) { clearTimeout(timer); timer = 0; }
    console.warn('druckauftraege: onSnapshot-Fehler', err);
    showMsg('Verbindung zum Online-Speicher unterbrochen.', true);
  });
}

function offline(msg) {
  col = null;
  setEnabled(false, msg || 'Nur in der Kommandozentrale als ganze Seite verfügbar.');
  render();
}

fillProjects();
resetForm();
if (!window.claude?.use) offline();
else {
  setEnabled(false, 'Verbinde mit dem Online-Speicher …');
  render();
  const dbP = use('db');
  const db = await withTimeout(dbP, LOAD_TIMEOUT);
  if (db === '__timeout') {
    offline('Der Online-Speicher hat nicht geantwortet.');
    dbP.then((late) => { if (late) subscribe(late); });
  } else if (!db) offline();
  else subscribe(db);
}
