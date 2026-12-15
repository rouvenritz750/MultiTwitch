// Prüfliste im Testraum – zugleich die Navigation: Antippen zeigt das Teil groß in der 3D-Ansicht.
// Neue/geänderte Teile (testraum/aenderungen.js) stehen mit Badge ganz oben, danach alle Teile nach Themen.
// ✓ bestätigt, ✗ lehnt mit Kommentar ab (in der Liste und direkt in der Ansicht), ◀ ▶ blättern in der gefilterten Liste.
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
const badge = c => c ? `<span class="badge ${c.art === 'neu' ? 'neu' : 'ge'}">${c.art === 'neu' ? 'NEU' : 'GEÄNDERT'}</span>` : '';

/**
 * exhibits: alle Teile { id, code, name, theme, … } in Themen-Reihenfolge
 * show(e):  zeigt das Teil in der 3D-Ansicht (null = nichts)
 * copy(text, button)
 */
export function initPruefung({ exhibits, show, copy }) {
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
  const ordered = [...changed, ...rest];     // Reihenfolge wie in der Liste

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

  function setUrteil(x, urteil, kommentar = '') {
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
  const list = $('pr-list');
  let ui = { filter: 'alle' };
  try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)) }; } catch {}
  let cur = null, editing = false;

  function toast(t) { const el = $('pr-toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2500); }

  function rowHtml(x) {
    const s = status(x), e = x.e;
    const st = s ? (s.urteil === 'ok' ? '<span class="st st-ok">✓ bestätigt</span>' : `<span class="st st-no">✗ ${esc(s.kommentar ? s.kommentar.slice(0, 60) + (s.kommentar.length > 60 ? ' …' : '') : 'abgelehnt')}</span>`) : '';
    return `<li class="${cur === x ? 'cur ' : ''}${s ? 's-' + s.urteil : ''}" data-k="${x.i}">
      <button class="go" data-act="go">${badge(x.change)}<b>${esc(e.code)}</b> ${esc(e.name)}${x.change ? `<small>${esc(x.change.stand)} · ${esc(x.change.text)}</small>` : ''}${st}</button>
      <button class="ja${s?.urteil === 'ok' ? ' on' : ''}" data-act="ok" aria-label="${esc(e.name)} bestätigen">✓</button>
      <button class="nein${s?.urteil === 'nein' ? ' on' : ''}" data-act="nein" aria-label="${esc(e.name)} ablehnen">✗</button>
    </li>`;
  }
  const passes = x => { const s = status(x); return ui.filter === 'alle' || (ui.filter === 'offen' ? !s : s?.urteil === 'nein'); };

  function render() {
    const done = changed.filter(status).length, all = entries.filter(status).length;
    const n = changed.length;
    $('pr-progress-text').textContent = n ? `${done} von ${n} Neuen/Geänderten geprüft` : `${all} von ${entries.length} geprüft`;
    $('pr-progress-all').textContent = n ? `Alle: ${all} / ${entries.length}` : '';
    $('pr-bar').style.width = (n ? done / n : all / entries.length) * 100 + '%';
    document.querySelectorAll('#pr-filter [data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === ui.filter));
    let html = '';
    const a = changed.filter(passes);
    if (a.length) html += `<li class="head">Neu &amp; geändert</li>` + a.map(rowHtml).join('');
    // übrige Teile nach Themen gruppiert
    let theme = null;
    for (const x of rest) {
      if (!passes(x)) continue;
      if (x.e.theme !== theme) { theme = x.e.theme; html += `<li class="head">${esc(x.e.code.replace(/\d+$/, ''))} · ${esc(theme)}</li>`; }
      html += rowHtml(x);
    }
    list.innerHTML = html || '<li class="empty">Keine Einträge für diesen Filter.</li>';
    renderCur();
  }
  function renderCur() {
    $('v-head').hidden = $('v-tools').hidden = !cur;
    $('v-empty').hidden = !!cur;
    if (!cur) { $('v-edit').hidden = true; return; }
    const s = status(cur), e = cur.e;
    $('v-name').innerHTML = badge(cur.change) + `<b>${esc(e.code)}</b>${esc(e.name)}`;
    $('v-text').textContent = cur.change ? `${cur.change.stand} · ${cur.change.text}` : e.theme;
    $('v-st').className = 'st ' + (s ? (s.urteil === 'ok' ? 'st-ok' : 'st-no') : '');
    $('v-st').textContent = s ? (s.urteil === 'ok' ? '✓ bestätigt' : '✗ abgelehnt' + (s.kommentar ? ': ' + s.kommentar : '')) : 'noch nicht geprüft';
    $('v-ok').classList.toggle('on', s?.urteil === 'ok');
    $('v-no').classList.toggle('on', s?.urteil === 'nein');
    $('v-edit').hidden = !editing;
  }

  function goTo(x, { scroll = true } = {}) {
    if (!x) return;
    const same = cur === x;
    cur = x; editing = false;
    $('v-text').classList.remove('ganz');
    if (!same) show(x.e);
    render();
    if (scroll) list.querySelector('li.cur')?.scrollIntoView({ block: 'nearest' });
    if (location.hash.slice(1) !== x.e.id) history.replaceState(null, '', location.pathname + location.search + '#' + encodeURIComponent(x.e.id));
  }
  function startEdit(x) {
    if (cur !== x) goTo(x);
    editing = true; renderCur();
    const s = status(x);
    $('pr-comment').value = s?.urteil === 'nein' ? s.kommentar || '' : '';
    $('pr-comment').focus({ preventScroll: true });
  }
  const toggleOk = x => { if (cur === x) editing = false; setUrteil(x, status(x)?.urteil === 'ok' ? null : 'ok'); };
  function nextOpen() {
    const start = cur ? ordered.indexOf(cur) + 1 : 0;
    const pool = [...ordered.slice(start), ...ordered.slice(0, start)];
    const x = pool.find(y => y.change && !status(y)) || pool.find(y => !status(y));
    if (x) goTo(x); else toast('Alles geprüft ✓');
  }
  // ◀ ▶: nächstes/vorheriges Teil der gefilterten Liste (rundherum)
  function step(dir) {
    const n = ordered.length;
    let i = cur ? ordered.indexOf(cur) : (dir > 0 ? -1 : 0);
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (passes(ordered[i]) && ordered[i] !== cur) return goTo(ordered[i]);
    }
    toast('Keine weiteren Teile in diesem Filter');
  }

  list.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const x = entries[+b.closest('li').dataset.k];
    if (b.dataset.act === 'go') goTo(x, { scroll: false });
    else if (b.dataset.act === 'ok') toggleOk(x);
    else startEdit(x);
  });
  $('v-ok').onclick = () => cur && toggleOk(cur);
  $('v-no').onclick = () => { if (!cur) return; if (editing) { editing = false; renderCur(); } else startEdit(cur); };
  $('pr-save').onclick = () => { if (!cur) return; editing = false; setUrteil(cur, 'nein', $('pr-comment').value.trim()); };
  $('pr-cancel').onclick = () => { editing = false; renderCur(); };
  $('pr-reset').onclick = () => { if (!cur) return; editing = false; setUrteil(cur, null); };
  $('pr-next').onclick = nextOpen;
  $('v-prev').onclick = () => step(-1);
  $('v-next').onclick = () => step(1);
  $('v-text').onclick = () => $('v-text').classList.toggle('ganz');
  $('pr-filter').onclick = ev => { const b = ev.target.closest('[data-f]'); if (!b) return; ui.filter = b.dataset.f; try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {} render(); list.scrollTop = 0; };
  $('pr-copy').onclick = ev => {
    const nein = entries.filter(x => status(x)?.urteil === 'nein');
    const text = nein.length
      ? 'Testraum-Prüfung – abgelehnte Teile:\n' + nein.map(x => { const s = status(x); return `- [${x.e.code}] ${x.e.name} (${x.e.id}) · Stand: ${x.stand} · Kommentar: ${s.kommentar || '(kein Kommentar)'}`; }).join('\n')
      : 'Testraum-Prüfung: keine abgelehnten Teile.';
    copy(text, ev.currentTarget);
  };
  addEventListener('keydown', ev => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (ev.key === 'ArrowRight') { step(1); ev.preventDefault(); }
    if (ev.key === 'ArrowLeft') { step(-1); ev.preventDefault(); }
  });

  // Deep-Link: #<teil-id> (oder #<code>) wählt das Teil
  const fromHash = () => {
    const h = decodeURIComponent(location.hash.slice(1));
    return h ? entries.find(x => x.e.id === h) || entries.find(x => x.e.code.toLowerCase() === h.toLowerCase()) : null;
  };
  addEventListener('hashchange', () => { const x = fromHash(); if (x && x !== cur) goTo(x); });

  render();
  // Start: Deep-Link, sonst das erste ungeprüfte neue/geänderte Teil (?pruefung bleibt gültig: die Liste ist immer offen)
  const first = fromHash() || ordered.find(y => y.change && !status(y)) || ordered.find(passes) || ordered[0];
  goTo(first);
}
