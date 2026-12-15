// Prüfliste im Testraum: alle Exponate, neue/geänderte (testraum/aenderungen.js) mit Badge ganz oben.
// Antippen springt zum Exponat, ✓ bestätigt, ✗ lehnt mit Kommentar ab.
// Speicher: online über claude.use("db"), Sammlung "pruefung", ein Dokument je Teil und Stand:
//   id   = "<exponat-id>@<stand>", unzulässige Zeichen ersetzt ("@" → "__", sonst alles außer A–Z a–z 0–9 _ - → "_")
//   data = { teil, stand, urteil: 'ok' | 'nein', kommentar, datum, code, name }
// Ohne db (oder wenn sie nicht antwortet): localStorage, Anzeige „Nur auf diesem Gerät“.
import { AENDERUNGEN } from './aenderungen.js';

const COL = 'pruefung';
const LOCAL_KEY = 'testraum-pruefung-v1';
const UI_KEY = 'testraum-pruefung-ui-v1';
const BESTAND = 'bestand';           // Stand für Teile ohne Eintrag im Manifest
const LOAD_TIMEOUT = 6000;

export const docId = (teil, stand) => (teil + '__' + stand).replace(/[^A-Za-z0-9_-]/g, '_');

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('__timeout'), ms))]);
const use = name => (window.claude?.use ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));

export function initPruefung({ exhibits, teleport, select, copy, setInset, hideStart }) {
  // pro Teil zählt der oberste Manifest-Eintrag
  const change = new Map();
  for (const a of AENDERUNGEN) if (!change.has(a.id)) change.set(a.id, a);
  const unknown = [...change.keys()].filter(id => !exhibits.some(e => e.id === id));
  if (unknown.length) console.warn('Testraum: Manifest nennt unbekannte Exponate:', unknown.join(', '));

  const entries = exhibits.map((e, i) => {
    const c = change.get(e.id);
    return { e, i, change: c || null, stand: c ? c.stand : BESTAND, key: docId(e.id, c ? c.stand : BESTAND) };
  });
  const changed = entries.filter(x => x.change);
  const rest = entries.filter(x => !x.change);
  const ordered = [...changed, ...rest];

  // ---------- Speicher ----------
  let urteile = {};
  try { urteile = JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch {}
  const saveLocal = () => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(urteile)); } catch {} };
  let col = null;
  const where = (kind, text) => { const w = $('pr-where'); w.dataset.kind = kind; w.textContent = text; };
  where('lokal', 'Nur auf diesem Gerät');

  (async () => {
    if (!window.claude?.use) return;
    where('verbinde', 'Verbinde …');
    const dbP = use('db');
    const db = await withTimeout(dbP, LOAD_TIMEOUT);
    const connect = d => {
      try {
        col = d.collection(COL);
        col.onSnapshot(snap => {
          const online = {};
          for (const doc of snap.docs) { const v = doc.data(); if (v && (v.urteil === 'ok' || v.urteil === 'nein')) online[doc.id] = v; }
          if (!snap.metadata?.fromCache) {
            // nur lokal vorhandene Urteile (vor der Verbindung gefällt) online nachtragen
            for (const [id, v] of Object.entries(urteile)) if (!online[id] && v._lokal) { const { _lokal, ...data } = v; col.doc(id).set(data).catch(() => {}); online[id] = data; }
            urteile = online; saveLocal(); render();
          }
        }, err => { console.warn('db', err?.code); where('lokal', 'Online nicht erreichbar · nur auf diesem Gerät'); col = null; });
        where('online', 'Online gespeichert');
      } catch (err) { console.warn('db', err); col = null; where('lokal', 'Nur auf diesem Gerät'); }
    };
    if (db === '__timeout') { where('lokal', 'Nur auf diesem Gerät (Online antwortet nicht)'); dbP.then(late => late && connect(late)); return; }
    if (!db) { where('lokal', 'Nur auf diesem Gerät'); return; }
    connect(db);
  })();

  async function setUrteil(x, urteil, kommentar = '') {
    if (!urteil) {
      delete urteile[x.key]; saveLocal();
      if (col) col.doc(x.key).delete().catch(err => { console.warn('db', err?.code); toast('Online löschen fehlgeschlagen'); });
    } else {
      const data = { teil: x.e.id, stand: x.stand, urteil, kommentar: kommentar.slice(0, 2000), datum: new Date().toISOString(), code: x.e.code, name: x.e.name };
      urteile[x.key] = col ? data : { ...data, _lokal: true }; saveLocal();
      if (col) col.doc(x.key).set(data).catch(err => { console.warn('db', err?.code); urteile[x.key] = { ...data, _lokal: true }; saveLocal(); toast('Online speichern fehlgeschlagen – lokal gemerkt'); });
    }
    render();
  }
  const status = x => urteile[x.key] || null;

  // ---------- Oberfläche ----------
  const panel = $('pruef'), list = $('pr-list');
  let ui = { filter: 'alle' };
  try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)) }; } catch {}
  let cur = null, editing = false, open = false;
  const narrow = () => matchMedia('(max-width:640px)').matches;

  function toast(t) { const el = $('pr-toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2500); }

  function rowHtml(x) {
    const s = status(x), e = x.e;
    const badge = x.change ? `<span class="badge ${x.change.art === 'neu' ? 'neu' : 'ge'}">${x.change.art === 'neu' ? 'NEU' : 'GEÄNDERT'}</span>` : '';
    const st = s ? (s.urteil === 'ok' ? '<span class="st st-ok">✓ bestätigt</span>' : `<span class="st st-no">✗ ${esc(s.kommentar ? s.kommentar.slice(0, 60) + (s.kommentar.length > 60 ? ' …' : '') : 'abgelehnt')}</span>`) : '';
    return `<li class="${cur === x ? 'cur ' : ''}${s ? 's-' + s.urteil : ''}" data-k="${x.i}">
      <button class="go" data-act="go">${badge}<b>${esc(e.code)}</b> ${esc(e.name)}${x.change ? `<small>${esc(x.change.stand)} · ${esc(x.change.text)}</small>` : ''}${st}</button>
      <button class="ja${s?.urteil === 'ok' ? ' on' : ''}" data-act="ok" aria-label="${esc(e.name)} bestätigen">✓</button>
      <button class="nein${s?.urteil === 'nein' ? ' on' : ''}" data-act="nein" aria-label="${esc(e.name)} ablehnen">✗</button>
    </li>`;
  }
  const passes = x => { const s = status(x); return ui.filter === 'alle' || (ui.filter === 'offen' ? !s : s?.urteil === 'nein'); };

  function render() {
    const done = changed.filter(status).length, all = entries.filter(status).length;
    const n = changed.length;
    $('pr-progress-text').textContent = n ? `${done} von ${n} geprüft` : `${all} von ${entries.length} geprüft`;
    $('pr-progress-all').textContent = n ? `Alle Teile: ${all} von ${entries.length}` : '';
    $('pr-bar').style.width = (n ? done / n : all / entries.length) * 100 + '%';
    const offen = changed.filter(x => !status(x)).length;
    $('pr-count').textContent = n ? `${offen ? offen + ' offen' : 'alles geprüft'}` : '';
    document.querySelectorAll('#pr-filter [data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === ui.filter));
    const a = changed.filter(passes), b = rest.filter(passes);
    let html = '';
    if (a.length) html += `<li class="head">Neu &amp; geändert</li>` + a.map(rowHtml).join('');
    if (b.length) html += `<li class="head">Alle weiteren Teile</li>` + b.map(rowHtml).join('');
    list.innerHTML = html || '<li class="empty">Keine Einträge für diesen Filter.</li>';
    renderCur();
  }
  function renderCur() {
    const box = $('pr-cur');
    if (!cur) { box.hidden = true; return; }
    box.hidden = false;
    const s = status(cur), e = cur.e;
    $('pr-cur-title').innerHTML = (cur.change ? `<span class="badge ${cur.change.art === 'neu' ? 'neu' : 'ge'}">${cur.change.art === 'neu' ? 'NEU' : 'GEÄNDERT'}</span>` : '') + `<b>${esc(e.code)}</b> ${esc(e.name)}`;
    $('pr-cur-info').textContent = cur.change ? `${cur.change.stand} · ${cur.change.text}` : e.theme;
    $('pr-cur-st').className = 'st ' + (s ? (s.urteil === 'ok' ? 'st-ok' : 'st-no') : '');
    $('pr-cur-st').textContent = s ? (s.urteil === 'ok' ? '✓ bestätigt' : '✗ abgelehnt' + (s.kommentar ? ': ' + s.kommentar : '')) : 'noch nicht geprüft';
    $('pr-ok').classList.toggle('on', s?.urteil === 'ok');
    $('pr-no').classList.toggle('on', s?.urteil === 'nein');
    $('pr-edit').hidden = !editing;
  }
  function layout() {
    document.body.classList.toggle('pruef-open', open);
    panel.hidden = !open;
    if (!open) { setInset(0, 0); return; }
    // freier Bildbereich: am Handy über dem (kompakten) Blatt, am Desktop rechts vom Panel
    requestAnimationFrame(() => {
      const r = panel.getBoundingClientRect();
      if (narrow()) setInset(0, innerHeight - r.top); else setInset(r.right, 0);
    });
  }
  function setOpen(v) { open = v; if (v) hideStart(); else { panel.classList.remove('kompakt'); } layout(); if (v) render(); }
  function compact(v) { panel.classList.toggle('kompakt', v); layout(); }

  function goTo(x, keepList = false) {
    cur = x; editing = false;
    teleport(x.e);
    render();
    if (narrow() && !keepList) compact(true);
    list.querySelector('li.cur')?.scrollIntoView({ block: 'nearest' });
  }
  function startEdit(x) {
    if (cur !== x) goTo(x);
    editing = true; renderCur();
    const s = status(x);
    $('pr-comment').value = s?.urteil === 'nein' ? s.kommentar || '' : '';
    $('pr-comment').focus({ preventScroll: true });
  }
  function nextOpen() {
    const start = cur ? ordered.indexOf(cur) + 1 : 0;
    const pool = [...ordered.slice(start), ...ordered.slice(0, start)];
    const x = pool.find(y => y.change && !status(y)) || pool.find(y => !status(y));
    if (x) goTo(x); else toast('Alles geprüft ✓');
  }

  list.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const x = entries[+b.closest('li').dataset.k];
    if (b.dataset.act === 'go') goTo(x);
    else if (b.dataset.act === 'ok') { if (status(x)?.urteil === 'ok') setUrteil(x, null); else { setUrteil(x, 'ok'); if (cur === x) editing = false; } }
    else startEdit(x);
  });
  $('pr-ok').onclick = () => { if (!cur) return; editing = false; if (status(cur)?.urteil === 'ok') setUrteil(cur, null); else setUrteil(cur, 'ok'); };
  $('pr-no').onclick = () => cur && startEdit(cur);
  $('pr-save').onclick = () => { if (!cur) return; editing = false; setUrteil(cur, 'nein', $('pr-comment').value.trim()); };
  $('pr-cancel').onclick = () => { editing = false; renderCur(); };
  $('pr-reset').onclick = () => { if (!cur) return; editing = false; setUrteil(cur, null); };
  $('pr-next').onclick = nextOpen;
  $('pr-next2').onclick = nextOpen;
  $('pr-expand').onclick = () => compact(!panel.classList.contains('kompakt'));
  $('pr-close').onclick = () => setOpen(false);
  $('pr-toggle').onclick = () => setOpen(!open);
  $('pr-filter').onclick = ev => { const b = ev.target.closest('[data-f]'); if (!b) return; ui.filter = b.dataset.f; try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {} render(); };
  $('pr-copy').onclick = ev => {
    const nein = entries.filter(x => status(x)?.urteil === 'nein');
    const text = nein.length
      ? 'Testraum-Prüfung – abgelehnte Teile:\n' + nein.map(x => { const s = status(x); return `- [${x.e.code}] ${x.e.name} (${x.e.id}) · Stand: ${x.stand} · Kommentar: ${s.kommentar || '(kein Kommentar)'}`; }).join('\n')
      : 'Testraum-Prüfung: keine abgelehnten Teile.';
    copy(text, ev.currentTarget);
  };
  addEventListener('resize', () => open && layout());
  // Auswahl im Raum (Klick auf Objekt) macht es auch in der Prüfliste aktuell
  window.addEventListener('testraum:select', ev => { const x = entries.find(y => y.e === ev.detail); if (x && open && cur !== x) { cur = x; editing = false; render(); } });

  const offen = changed.filter(x => !status(x)).length;
  $('pr-count').textContent = changed.length ? (offen ? offen + ' offen' : 'alles geprüft') : '';
  render();
  if (new URLSearchParams(location.search).has('pruefung')) setOpen(true);
}
