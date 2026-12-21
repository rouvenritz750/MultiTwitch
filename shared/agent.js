// Rubrik-Agent: ein Chat pro Rubrik (Claude in der Seite) + Auftragsliste mit Go / Test / Live.
//
// Einbinden (ganze Seiten mit Online-Speicher, also open:'page'):
//   <script type="module" src="../shared/agent.js" data-rubrik="spanisch"></script>
// Die Seite bekommt einen kleinen, verschiebbaren ✦-Knopf; er öffnet Chat und Aufträge dieser Rubrik.
//
// Speicher: Sammlung "agent" im Online-Speicher
//   chat_<rubrik>          { verlauf: [{ r: 'du'|'agent', t, z }] }      – Gesprächsverlauf (gekürzt)
//   a_<rubrik>_<zeit>      Auftrag { rubrik, titel, beschreibung, status, vorschlag?, notizen:[{z,t}], erstellt, geaendert }
// Status-Ablauf:
//   neu → (Claude arbeitet aus) arbeit → bereit (wartet auf Go) → go → test (auf TEST) → ok (getestet) → live
//   zurueck = du willst Änderungen (Notiz) · verworfen
// Claude (die Entwicklung) liest die Aufträge auf Zuruf („Aufträge abarbeiten“) und schreibt Status + Vorschlag zurück.

import { MODULE, TEST } from '../versionen.js';
import { SECTIONS } from '../hub/sections.js';

export const COL = 'agent';
export const STATUS = {
  neu: { text: 'Neu – Claude legt gleich los', farbe: '#7aa7ff' },
  zurueck: { text: 'Änderung gewünscht – Claude legt gleich los', farbe: '#7aa7ff' },
  arbeit: { text: 'Claude arbeitet daran', farbe: '#c58cff' },
  frage: { text: 'Claude hat eine Frage', farbe: '#ff8fb0' },
  bereit: { text: 'Vorschlag fertig – wartet auf dein Go', farbe: '#ffb23e' },
  go: { text: 'Go – wird umgesetzt', farbe: '#ffd75e' },
  test: { text: 'Fertig auf TEST – testen, dann Go', farbe: '#3ee0c1' },
  ok: { text: 'Go – wird live gestellt', farbe: '#7bd88f' },
  live: { text: 'Live', farbe: '#6b7a6b' },
  verworfen: { text: 'Verworfen', farbe: '#6b6b6b' },
};
export const OFFEN = ['neu', 'zurueck', 'arbeit', 'frage', 'bereit', 'go', 'test', 'ok'];

// alle Rubriken (inkl. Einträge in Ordnern) + die Kommandozentrale selbst
export function rubriken() {
  const out = [{ id: 'zentrale', title: 'Kommandozentrale', info: 'Startseite mit Desktop, Startmenü, Fenstern und Einstellungen.', color: '#8fb8ff' }];
  for (const s of SECTIONS) {
    if (s.items) for (const it of s.items) out.push({ id: it.id, title: it.title, info: it.info || '', color: it.color, ordner: s.title });
    else out.push({ id: s.id, title: s.title, info: s.info || '', color: s.color });
  }
  return out;
}
export const rubrikVon = (id) => rubriken().find(r => r.id === id) || { id, title: id, info: '', color: '#8fb8ff' };

const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
const jetzt = () => new Date().toISOString();
const use = (name) => (window.claude?.use ? Promise.resolve().then(() => window.claude.use(name)).catch(() => null) : Promise.resolve(null));

// ---------- Speicher (gemeinsam für Widget und Übersicht) ----------
let speicherP = null;
export function speicher() {
  if (speicherP) return speicherP;
  speicherP = (async () => {
    const db = await use('db');
    if (!db) return null;
    let col;
    try { col = db.collection(COL); } catch { return null; }
    const hoerer = new Set();
    const stand = { geladen: false, docs: new Map() };
    col.onSnapshot((snap) => {
      const m = new Map();
      // Kopie: Daten aus dem Online-Speicher sind eingefroren
      for (const d of snap.docs) m.set(d.id, clone(d.data()));
      stand.docs = m;
      if (!snap.metadata?.fromCache) stand.geladen = true;
      for (const f of hoerer) { try { f(stand); } catch (e) { console.warn('agent:', e); } }
    }, (err) => console.warn('agent: onSnapshot', err?.code));
    const schreib = async (id, data) => {
      try { await col.doc(id).set(clone(data)); }
      catch (e) {
        if (e?.code === 'unavailable') { await new Promise(r => setTimeout(r, 900)); return col.doc(id).set(clone(data)); }
        throw e;
      }
    };
    return {
      stand, schreib,
      abo(f) { hoerer.add(f); if (stand.docs.size || stand.geladen) f(stand); return () => hoerer.delete(f); },
      auftraege(rubrik) {
        const out = [];
        for (const [id, d] of stand.docs) if (id.startsWith('a_') && (!rubrik || d.rubrik === rubrik)) out.push({ id, ...d });
        return out.sort((a, b) => String(b.erstellt).localeCompare(String(a.erstellt)));
      },
      chat(rubrik) { return stand.docs.get('chat_' + rubrik)?.verlauf || []; },
      async setzeStatus(id, status, notiz) {
        const a = stand.docs.get(id); if (!a) return;
        const n = { ...a, status, geaendert: jetzt() };
        n.notizen = [...(a.notizen || [])];
        if (notiz) n.notizen.push({ z: jetzt(), t: notiz, von: 'du' });
        n.notizen.push({ z: jetzt(), t: 'Status: ' + (STATUS[status]?.text || status), von: 'system' });
        await schreib(id, n);
      },
      async neuerAuftrag(rubrik, titel, beschreibung) {
        const id = `a_${rubrik}_${Date.now().toString(36)}`;
        await schreib(id, { rubrik, titel: String(titel).slice(0, 140), beschreibung: String(beschreibung).slice(0, 4000), status: 'neu', notizen: [], erstellt: jetzt(), geaendert: jetzt(), server: TEST ? 'test' : 'live' });
        return id;
      },
      async ergaenze(id, text) {
        const a = stand.docs.get(id); if (!a) throw new Error('Auftrag nicht gefunden');
        const n = { ...a, geaendert: jetzt(), notizen: [...(a.notizen || []), { z: jetzt(), t: String(text).slice(0, 2000), von: 'du' }] };
        if (['bereit', 'test', 'ok', 'live', 'frage'].includes(a.status)) n.status = 'zurueck';
        await schreib(id, n);
      },
      async chatSpeichern(rubrik, verlauf) { await schreib('chat_' + rubrik, { verlauf: verlauf.slice(-60) }); },
    };
  })();
  return speicherP;
}

// ---------- kleine DOM-Helfer ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const datum = (iso) => { try { const d = new Date(iso); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

export const BESCHEID_TEXT = 'Aufträge abarbeiten';

// „▶ Aufträge abarbeiten“: schickt Claude (der Entwicklungs-Sitzung) direkt eine Nachricht über die
// Kommentar-Funktion der Seite – das weckt Claude, ohne dass im Chat etwas geschrieben werden muss.
// Der Faden wird wiederverwendet (Dokument _claude), damit nicht für jeden Tipp ein neuer entsteht.
let kommentareP = null;
const kommentare = () => (kommentareP ||= use('comments'));
function zusammenfassung(sp) {
  const n = {}; for (const a of sp?.auftraege() || []) n[a.status] = (n[a.status] || 0) + 1;
  const teile = ['neu', 'zurueck', 'go', 'ok', 'bereit', 'test'].filter(k => n[k]).map(k => `${k}: ${n[k]}`);
  return teile.length ? teile.join(', ') : 'keine offenen';
}
// Claude wecken (aus einer Tipp-Geste heraus). Antwort: { ok, text }
export async function wecke(grund, ankerEl) {
  try {
    const c = await kommentare();
    if (!c || typeof c.sendToClaude !== 'function') return { ok: false, text: 'Claude lässt sich von hier aus nicht direkt anstoßen – sag im Chat mit Claude „' + BESCHEID_TEXT + '“.' };
    const kann = await c.canSendToClaude().catch(() => 'off');
    if (kann !== 'available') return { ok: false, text: kann === 'no_session' ? 'Claude ist gerade nicht erreichbar. Sag im Chat mit Claude „' + BESCHEID_TEXT + '“, sobald die Sitzung wieder da ist.' : 'Claude lässt sich von hier aus gerade nicht anstoßen – sag im Chat „' + BESCHEID_TEXT + '“.' };
    const sp = await speicher();
    const text = `${grund} (${TEST ? 'TEST' : 'LIVE'} · Stand: ${zusammenfassung(sp)})`.slice(0, 1500);
    const alt = sp?.stand.docs.get('_claude')?.threadId;
    let res = null;
    if (alt) { try { res = await c.sendToClaude({ threadId: alt, text }); } catch (e) { if (!['reply_limit', 'not_found', 'invalid'].includes(e?.code)) throw e; } }
    if (!res) res = await c.sendToClaude({ anchor: await c.anchorFor(ankerEl || document.body), text });
    if (sp && res?.threadId) sp.schreib('_claude', { threadId: res.threadId, zuletzt: jetzt() }).catch(() => {});
    return { ok: true, text: '✓ Claude legt los – den Fortschritt siehst du beim Auftrag.' };
  } catch (e) {
    const c = e?.code;
    return { ok: false, text: c === 'consent_required' ? 'Bitte einmal erlauben, dass die Seite Claude Bescheid geben darf, dann „Claude anstoßen“ tippen.'
      : c === 'rate_limited' ? 'Gerade zu viele Anfragen – gleich nochmal „Claude anstoßen“.'
      : c === 'claude_unavailable' ? 'Claude ist gerade nicht erreichbar – später „Claude anstoßen“ tippen.'
      : 'Claude konnte nicht angestoßen werden – tippe „Claude anstoßen“ oder sag es im Chat.' };
  }
}
const losInfos = new Set();
let letzteInfo = null; // bleibt nach dem Neuzeichnen der Liste kurz stehen
export function zeigeInfo(t) { letzteInfo = { t, z: Date.now() }; for (const el of losInfos) if (el.isConnected) el.textContent = t; else losInfos.delete(el); }
export async function claudeLos(knopf, ankerEl, info) {
  knopf.disabled = true; zeigeInfo('Sende an Claude …');
  const r = await wecke(BESCHEID_TEXT, ankerEl);
  zeigeInfo(r.text); info.textContent = r.text;
  knopf.disabled = false;
}
export function losKnopf(ankerEl) {
  const info = h('p', { class: 'los-info' }, letzteInfo && Date.now() - letzteInfo.z < 180000 ? letzteInfo.t : 'Normalerweise nicht nötig: Claude startet bei neuen Aufträgen und bei deinem Go von selbst. Nur falls etwas hängen bleibt.');
  losInfos.add(info);
  const knopf = h('button', { class: 'ag-btn leise', type: 'button' }, '↻ Claude anstoßen');
  knopf.onclick = () => claudeLos(knopf, ankerEl(), info);
  return h('div', { class: 'bescheid' }, knopf, info);
}

// Karte eines Auftrags mit den passenden Knöpfen (für Widget und Übersicht)
export function auftragKarte(sp, a, { mitRubrik = false, onAendern } = {}) {
  const st = STATUS[a.status] || { text: a.status, farbe: '#888' };
  const knoepfe = h('div', { class: 'ag-knoepfe' });
  const frage = async (titel, platzhalter) => {
    const t = prompt(titel + '\n\n' + platzhalter, '');
    return t && t.trim() ? t.trim() : null;
  };
  const info = h('p', { class: 'los-info', hidden: true });
  let wahl = null;
  const melde = (r) => { info.hidden = false; info.textContent = r.text; zeigeInfo(r.text); };
  // jede Aktion stößt Claude gleich mit an
  const mitWecken = (fn, grund) => async (e) => { const btn = e.currentTarget; btn.disabled = true; try { if (await fn() !== false) melde(await wecke(`${grund}: „${a.titel}“`, btn)); } finally { btn.disabled = false; } };
  const aendern = mitWecken(async () => {
    if (onAendern) { onAendern(a); return false; }
    const t = await frage(a.status === 'frage' ? 'Deine Antwort an Claude' : 'Was soll anders werden?', a.status === 'frage' ? (a.frage || '') : 'Beschreib kurz, was Claude ändern soll.');
    if (!t) return false;
    await sp.setzeStatus(a.id, 'zurueck', t);
  }, 'Änderung/Antwort');
  if (a.status === 'test' || a.status === 'bereit') {
    knoepfe.append(h('button', { class: 'ag-btn go', type: 'button', onclick: mitWecken(() => sp.setzeStatus(a.id, 'ok'), 'Go – live stellen') }, a.status === 'test' ? 'Go – live stellen' : 'Go'),
      h('button', { class: 'ag-btn leise', type: 'button', onclick: aendern }, 'Noch nicht …'));
  } else if (a.status === 'frage') {
    const opts = Array.isArray(a.optionen) ? a.optionen.filter(o => typeof o === 'string' && o.trim()).slice(0, 6) : [];
    if (opts.length) {
      wahl = h('div', { class: 'ag-wahl' }, opts.map(o => h('button', { class: 'ag-btn wahl', type: 'button',
        onclick: mitWecken(() => sp.setzeStatus(a.id, 'zurueck', 'Antwort: ' + o), 'Antwort') }, o)));
      knoepfe.append(h('button', { class: 'ag-btn leise', type: 'button', onclick: aendern }, 'Eigene Antwort …'));
    } else knoepfe.append(h('button', { class: 'ag-btn go', type: 'button', onclick: aendern }, 'Antworten …'));
  } else if (['neu', 'zurueck', 'arbeit'].includes(a.status)) {
    knoepfe.append(h('button', { class: 'ag-btn leise', type: 'button', onclick: mitWecken(async () => { const t = await frage('Ergänzung für Claude', ''); if (!t) return false; await sp.ergaenze(a.id, t); }, 'Ergänzung') }, 'Ergänzen …'));
  }
  if (OFFEN.includes(a.status) && a.status !== 'ok') {
    knoepfe.append(h('button', { class: 'ag-btn leise klein', type: 'button', onclick: () => { if (confirm('Auftrag „' + a.titel + '“ verwerfen?')) sp.setzeStatus(a.id, 'verworfen'); } }, 'Verwerfen'));
  }
  const notizen = (a.notizen || []).filter(n => n.von !== 'system');
  return h('article', { class: 'ag-auftrag', style: `--st:${st.farbe}` },
    h('div', { class: 'ag-kopf' },
      h('span', { class: 'ag-pill' }, st.text),
      mitRubrik ? h('span', { class: 'ag-rubrik' }, rubrikVon(a.rubrik).title) : null,
      a.server === 'test' ? h('span', { class: 'ag-rubrik' }, 'aus TEST') : null),
    h('h4', {}, a.titel || 'Ohne Titel'),
    arbeitAnzeige(a),
    a.beschreibung ? h('p', { class: 'ag-text' }, a.beschreibung) : null,
    a.status === 'frage' && a.frage ? h('div', { class: 'ag-vorschlag ag-frage' }, h('b', {}, 'Claude fragt'), h('p', {}, a.frage), wahl) : null,
    a.vorschlag ? h('div', { class: 'ag-vorschlag' }, h('b', {}, a.status === 'test' ? 'Was auf TEST geändert ist' : 'Claudes Vorschlag'), h('p', {}, a.vorschlag)) : null,
    notizen.length ? h('details', { class: 'ag-notizen' }, h('summary', {}, `${notizen.length} ${notizen.length === 1 ? 'Notiz' : 'Notizen'}`),
      notizen.map(n => h('p', {}, h('small', {}, datum(n.z) + (n.von === 'claude' ? ' · Claude' : '')), ' ', n.t))) : null,
    h('small', { class: 'ag-zeit' }, 'Erstellt ' + datum(a.erstellt) + (a.geaendert && a.geaendert !== a.erstellt ? ' · geändert ' + datum(a.geaendert) : '')),
    knoepfe.childNodes.length ? knoepfe : null, info);
}

// Was Claude gerade an einem Auftrag tut und wie weit er ist (Felder taetigkeit, fortschritt 0–100, von Claude geschrieben)
export function arbeitAnzeige(a) {
  if (!['arbeit', 'go'].includes(a.status) || (a.taetigkeit == null && a.fortschritt == null)) return null;
  const pz = Math.max(0, Math.min(100, Math.round(Number(a.fortschritt) || 0)));
  return h('div', { class: 'ag-arbeit' },
    h('div', { class: 'ag-arbeit-zeile' }, h('span', { class: 'ag-puls' }), h('span', {}, a.taetigkeit || 'Claude arbeitet …'), h('b', {}, `ca. ${pz} %`)),
    h('div', { class: 'ag-balken' }, h('i', { style: `width:${pz}%` })),
    a.taetigkeitZeit ? h('small', { class: 'ag-zeit' }, 'Stand ' + datum(a.taetigkeitZeit)) : null);
}

export const CSS = `
:host, .ag-root { --ag-bg:#16181d; --ag-karte:#20232a; --ag-linie:#323743; --ag-text:#e9ecf2; --ag-dim:#9aa3b2; --ag-akzent:#8fb8ff; font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ag-text); }
* { box-sizing: border-box; }
.ag-btn { font: inherit; font-weight: 600; border: 0; border-radius: 12px; padding: 10px 14px; background: var(--ag-akzent); color: #0d1118; cursor: pointer; min-height: 42px; }
.ag-btn.go { background: #7bd88f; }
.ag-btn.leise { background: transparent; color: var(--ag-text); border: 1px solid var(--ag-linie); }
.ag-btn.klein { padding: 6px 10px; min-height: 34px; font-size: 13px; color: var(--ag-dim); }
.ag-btn:disabled { opacity: .5; cursor: default; }
.ag-auftrag { background: var(--ag-karte); border: 1px solid var(--ag-linie); border-left: 4px solid var(--st); border-radius: 14px; padding: 12px 14px; margin: 0 0 10px; }
.ag-auftrag h4 { margin: 6px 0 4px; font-size: 16px; }
.ag-kopf { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ag-pill { font-size: 12px; font-weight: 700; color: #0d1118; background: var(--st); border-radius: 99px; padding: 2px 9px; }
.ag-rubrik { font-size: 12px; color: var(--ag-dim); border: 1px solid var(--ag-linie); border-radius: 99px; padding: 1px 8px; }
.ag-text { margin: 0 0 6px; white-space: pre-wrap; color: #d5dae4; }
.ag-vorschlag { background: #1a2620; border: 1px solid #2e4a38; border-radius: 10px; padding: 8px 10px; margin: 6px 0; }
.ag-frage { background: #2e1a26; border-color: #6b3550; }
.ag-wahl { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.ag-btn.wahl { background: #3a2433; color: var(--ag-text); border: 1px solid #7a4462; text-align: left; font-weight: 600; }
.ag-btn.wahl:active { background: #ff8fb0; color: #0d1118; }
.ag-vorschlag p { margin: 4px 0 0; white-space: pre-wrap; }
.ag-notizen { margin: 4px 0; color: var(--ag-dim); font-size: 14px; }
.ag-notizen p { margin: 4px 0; white-space: pre-wrap; }
.ag-arbeit { background: #221a30; border: 1px solid #4a3866; border-radius: 10px; padding: 8px 10px; margin: 6px 0; }
.ag-arbeit-zeile { display: flex; align-items: center; gap: 8px; }
.ag-arbeit-zeile span:nth-child(2) { flex: 1; }
.ag-arbeit-zeile b { color: #c58cff; font-size: 13px; white-space: nowrap; }
.ag-puls { width: 9px; height: 9px; border-radius: 50%; background: #c58cff; flex: none; animation: ag-puls 1.2s ease-in-out infinite; }
@keyframes ag-puls { 50% { opacity: .25; transform: scale(.7); } }
.ag-balken { height: 6px; border-radius: 3px; background: #322742; margin-top: 7px; overflow: hidden; }
.ag-balken i { display: block; height: 100%; background: linear-gradient(90deg, #9d6cff, #c58cff); border-radius: 3px; transition: width .6s; }
@media (prefers-reduced-motion: reduce) { .ag-puls { animation: none; } }
.ag-zeit { display: block; color: var(--ag-dim); font-size: 12px; margin-top: 4px; }
.ag-knoepfe { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.bescheid { background: #1c2230; border: 1px dashed var(--ag-linie); border-radius: 14px; padding: 12px 14px; margin: 12px 0; }
.bescheid .los { width: 100%; background: #ffd75e; font-size: 16px; min-height: 48px; }
.los-info { margin: 8px 0 0; color: #cfd6e2; font-size: 14px; }
`;

// ---------- Widget ----------
const WIDGET_CSS = `
.fab { position: fixed; z-index: 2147483000; width: 40px; height: 40px; opacity: .88; border-radius: 50%; border: 1px solid rgba(255,255,255,.25);
  background: rgba(22,24,29,.82); color: #ffd75e; font-size: 19px; display: grid; place-items: center; cursor: grab; touch-action: none;
  box-shadow: 0 4px 16px rgba(0,0,0,.4); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); user-select: none; -webkit-user-select: none; }
.fab.arbeitet::after { content: ''; position: absolute; inset: -4px; border-radius: 50%; border: 2px solid transparent; border-top-color: #c58cff; border-right-color: #c58cff; animation: ag-dreh 1.1s linear infinite; }
@keyframes ag-dreh { to { transform: rotate(360deg); } }
.fab .badge { position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; border-radius: 10px; background: #ffb23e; color: #0d1118; font: 700 12px/20px system-ui; text-align: center; padding: 0 5px; }
.fab .badge[hidden] { display: none; }
.panel { position: fixed; inset: 0; z-index: 2147483001; background: var(--ag-bg); display: flex; flex-direction: column;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.panel[hidden] { display: none; }
@media (min-width: 760px) { .panel { inset: auto 16px 16px auto; width: 420px; height: min(720px, calc(100vh - 32px)); border-radius: 18px; border: 1px solid var(--ag-linie); box-shadow: 0 20px 60px rgba(0,0,0,.5); padding: 0; overflow: hidden; } }
.p-kopf { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--ag-linie); }
.p-kopf .titel { flex: 1; min-width: 0; }
.p-kopf .titel b { display: block; font-size: 16px; }
.p-kopf .titel small { color: var(--ag-dim); }
.zu { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--ag-linie); background: transparent; color: var(--ag-text); font-size: 20px; cursor: pointer; }
.tabs { display: flex; gap: 6px; padding: 8px 14px 0; }
.tab { flex: 1; font: inherit; font-weight: 600; padding: 9px; border-radius: 10px 10px 0 0; border: 1px solid var(--ag-linie); border-bottom: 0; background: transparent; color: var(--ag-dim); cursor: pointer; }
.tab[aria-selected="true"] { background: var(--ag-karte); color: var(--ag-text); }
.inhalt { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 12px 14px; border-top: 1px solid var(--ag-linie); }
.msg { max-width: 88%; padding: 9px 12px; border-radius: 14px; margin: 0 0 8px; white-space: pre-wrap; word-wrap: break-word; }
.msg.du { margin-left: auto; background: #2b4a7a; border-bottom-right-radius: 4px; }
.msg.agent { background: var(--ag-karte); border: 1px solid var(--ag-linie); border-bottom-left-radius: 4px; }
.msg.info { max-width: 100%; background: #1a2620; border: 1px solid #2e4a38; font-size: 14px; }
.msg.denkt { color: var(--ag-dim); font-style: italic; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; }
.chip { font: inherit; font-weight: 600; font-size: 14px; border-radius: 99px; padding: 8px 14px; min-height: 38px; border: 1px solid var(--ag-akzent); background: #1e2a40; color: var(--ag-text); cursor: pointer; }
.chip.leise { border-color: var(--ag-linie); background: transparent; color: var(--ag-dim); }
.leer { color: var(--ag-dim); text-align: center; margin: 24px 8px; }
.eingabe { display: flex; gap: 8px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid var(--ag-linie); align-items: flex-end; }
@media (min-width: 760px) { .eingabe { padding-bottom: 10px; } }
.eingabe textarea { flex: 1; font: inherit; font-size: 16px; color: var(--ag-text); background: var(--ag-karte); border: 1px solid var(--ag-linie); border-radius: 12px; padding: 10px 12px; resize: none; max-height: 140px; min-height: 44px; }
.hinweis { color: var(--ag-dim); font-size: 13px; margin: 0 0 10px; }
.gruppe { color: var(--ag-dim); font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; margin: 14px 0 8px; }
`;

function anweisung(r, auftraege) {
  const mod = MODULE[r.id];
  const verlauf = mod ? mod.verlauf.slice(0, 6).map(v => `- ${v.v} (${v.datum}): ${v.text}`).join('\n') : '(keine Versionsliste)';
  const offen = auftraege.filter(a => OFFEN.includes(a.status));
  const liste = offen.length ? offen.map(a => `- [${a.id}] „${a.titel}“ – Status: ${STATUS[a.status]?.text || a.status}${a.vorschlag ? `\n  Vorschlag von Claude: ${a.vorschlag.slice(0, 600)}` : ''}${a.beschreibung ? `\n  Beschreibung: ${a.beschreibung.slice(0, 400)}` : ''}`).join('\n') : '(keine offenen Aufträge)';
  return `Du bist der Agent für die Rubrik „${r.title}“${r.ordner ? ` (im Ordner „${r.ordner}“)` : ''} in der privaten Web-App „Kommandozentrale“ deines Nutzers. Die App ist eine Sammlung kleiner Apps und Spiele, die Claude (die Entwicklung, eine andere Claude-Sitzung) für den Nutzer programmiert. Der Nutzer benutzt sie vor allem auf dem iPhone.

Über diese Rubrik: ${r.info || '–'}
Letzte Versionen:
${verlauf}

Deine Aufgabe:
- Mit dem Nutzer über Wünsche, Fehler und Ideen für diese Rubrik reden, kurz nachfragen, wenn etwas unklar ist (höchstens 1 Frage auf einmal), und Vorschläge machen. Bei jeder Rückfrage rufst du zusätzlich auswahl_anbieten mit 4–5 passenden Antworten auf, damit der Nutzer nur tippen muss.
- Daraus klare Aufträge für die Entwicklung formulieren: was genau sich ändern soll, wo, wie es sich anfühlen soll, bei Fehlern: wann und wie er auftritt.
- Einen Auftrag legst du mit dem Werkzeug auftrag_anlegen an, sobald klar ist, was gewünscht ist (bei eindeutigen Wünschen direkt, ohne lange nachzufragen, und du sagst das). Mehrere unabhängige Wünsche = mehrere Aufträge. Claude fängt danach sofort an.
- Will der Nutzer einen bestehenden Auftrag ändern oder ergänzen, nutze auftrag_ergaenzen.
- Du programmierst NICHT selbst und änderst nichts an der App. Ablauf: Auftrag → Claude (die Entwicklung) fängt sofort an, der Fortschritt steht im Tab „Aufträge“ → fertig heißt: automatisch auf dem TEST-Server → der Nutzer testet und tippt „Go – live stellen“ (oder sagt Claude im Chat „Go“) → live. Hat Claude eine Frage, steht sie beim Auftrag mit „Antworten …“.
- Erfinde keine Funktionen, die es nicht gibt; wenn du etwas über die App nicht weißt, sag das und frag nach.

Offene Aufträge dieser Rubrik:
${liste}

Antworte auf Deutsch, locker in Du-Form, kurz (meist 1–4 Sätze), ohne Markdown-Überschriften.`;
}

function starteWidget() {
  const tag = document.querySelector('script[data-rubrik]');
  const rubrikId = tag?.dataset.rubrik || 'zentrale';
  const r = rubrikVon(rubrikId);
  const POS_KEY = 'agent.pos.' + rubrikId;

  const host = h('div', { id: 'rubrik-agent' });
  const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', {}, CSS + WIDGET_CSS));
  const wrap = h('div', { class: 'ag-root' });
  root.append(wrap);

  const badge = h('span', { class: 'badge', hidden: true });
  const fab = h('button', { class: 'fab', type: 'button', title: `Agent für ${r.title}`, 'aria-label': `Agent für ${r.title} öffnen` }, '✦', badge);
  const tabChat = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, 'Chat');
  const tabAuf = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, 'Aufträge');
  const inhalt = h('div', { class: 'inhalt' });
  const ta = h('textarea', { rows: '1', placeholder: 'Wunsch, Fehler oder Idee …', 'aria-label': 'Nachricht an den Agent', enterkeyhint: 'send' });
  const senden = h('button', { class: 'ag-btn', type: 'button' }, 'Senden');
  const eingabe = h('div', { class: 'eingabe' }, ta, senden);
  const status = h('small', {}, TEST ? 'TEST-Server' : 'Wünsche, Fehler, Ideen');
  const panel = h('div', { class: 'panel', hidden: true, role: 'dialog', 'aria-label': `Agent ${r.title}` },
    h('div', { class: 'p-kopf' }, h('span', { style: `font-size:22px;color:${r.color || '#ffd75e'}` }, '✦'), h('div', { class: 'titel' }, h('b', {}, `Agent · ${r.title}`), status),
      h('button', { class: 'zu', type: 'button', 'aria-label': 'Schließen', onclick: () => zu() }, '×')),
    h('div', { class: 'tabs', role: 'tablist' }, tabChat, tabAuf),
    inhalt, eingabe);
  wrap.append(fab, panel);
  document.body.append(host);

  // ---- Knopf verschiebbar, Position merken ----
  const setzePos = (x, y) => {
    const m = 4, w = 40;
    x = Math.max(m, Math.min(innerWidth - w - m, x)); y = Math.max(m, Math.min(innerHeight - w - m, y));
    fab.style.left = x + 'px'; fab.style.top = y + 'px';
    return { x, y };
  };
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(POS_KEY)); } catch { /* egal */ }
  const startPos = () => setzePos(pos?.x ?? innerWidth - 44, pos?.y ?? Math.round(innerHeight * 0.7));
  startPos();
  addEventListener('resize', startPos);
  let zug = null;
  fab.addEventListener('pointerdown', (e) => { zug = { sx: e.clientX, sy: e.clientY, x: fab.offsetLeft, y: fab.offsetTop, bewegt: false }; fab.setPointerCapture(e.pointerId); e.stopPropagation(); });
  fab.addEventListener('pointermove', (e) => {
    if (!zug) return;
    const dx = e.clientX - zug.sx, dy = e.clientY - zug.sy;
    if (!zug.bewegt && Math.hypot(dx, dy) < 6) return;
    zug.bewegt = true; pos = setzePos(zug.x + dx, zug.y + dy);
  });
  fab.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    if (zug?.bewegt) { try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* egal */ } }
    else auf();
    zug = null;
  });
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'mousedown', 'click', 'keydown']) fab.addEventListener(ev, (e) => e.stopPropagation());
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'keydown', 'keyup', 'wheel']) panel.addEventListener(ev, (e) => e.stopPropagation());

  // ---- Zustand ----
  let sp = null, sample = null, ansicht = 'chat', offen = false, denkt = false, entwurf = '';
  let verlauf = [];
  let naechsteOpts = null;
  const auftraege = () => (sp ? sp.auftraege(rubrikId) : []);

  function auf() { offen = true; panel.hidden = false; fab.hidden = true; zeichne(); if (ansicht === 'chat' && matchMedia('(pointer: fine)').matches) ta.focus(); }
  function zu() { offen = false; panel.hidden = true; fab.hidden = false; }
  tabChat.onclick = () => { ansicht = 'chat'; zeichne(); };
  tabAuf.onclick = () => { ansicht = 'auftraege'; zeichne(); };

  function zaehle() {
    const n = auftraege().filter(a => ['bereit', 'test', 'frage'].includes(a.status)).length;
    badge.hidden = !n; badge.textContent = String(n);
    fab.classList.toggle('arbeitet', auftraege().some(a => a.status === 'arbeit'));
    const offenN = auftraege().filter(a => OFFEN.includes(a.status)).length;
    tabAuf.textContent = offenN ? `Aufträge (${offenN})` : 'Aufträge';
  }

  function zeichne() {
    zaehle();
    if (!offen) return;
    tabChat.setAttribute('aria-selected', String(ansicht === 'chat'));
    tabAuf.setAttribute('aria-selected', String(ansicht === 'auftraege'));
    eingabe.hidden = ansicht !== 'chat';
    eingabe.style.display = ansicht === 'chat' ? '' : 'none';
    const unten = inhalt.scrollHeight - inhalt.scrollTop - inhalt.clientHeight < 40;
    inhalt.replaceChildren();
    if (!sp) { inhalt.append(h('p', { class: 'leer' }, 'Verbinde mit dem Online-Speicher …')); return; }
    if (ansicht === 'chat') {
      if (!sample) inhalt.append(h('p', { class: 'msg info' }, 'Claude ist hier gerade nicht erreichbar. Du kannst unter „Aufträge“ trotzdem alles ansehen; neue Wünsche kannst du hier als Auftrag aufschreiben.'));
      if (!verlauf.length) inhalt.append(h('p', { class: 'leer' }, `Was soll an „${r.title}“ besser werden? Erzähl einfach – ich frag nach und mache daraus Aufträge für Claude.`));
      for (const m of verlauf) inhalt.append(h('div', { class: 'msg ' + (m.r === 'du' ? 'du' : m.r === 'info' ? 'info' : 'agent') }, m.t));
      const letzte = verlauf[verlauf.length - 1];
      if (!denkt && letzte?.r === 'agent' && Array.isArray(letzte.o) && letzte.o.length)
        inhalt.append(h('div', { class: 'chips' }, letzte.o.map(o => h('button', { class: 'chip', type: 'button', onclick: () => sende(String(o)) }, String(o))),
          h('button', { class: 'chip leise', type: 'button', onclick: () => ta.focus() }, 'Selbst schreiben …')));
      if (denkt) inhalt.append(h('div', { class: 'msg agent denkt' }, entwurf || 'denkt nach …'));
      if (unten || denkt) inhalt.scrollTop = inhalt.scrollHeight;
    } else {
      const liste = auftraege();
      const offenL = liste.filter(a => OFFEN.includes(a.status)), fertig = liste.filter(a => !OFFEN.includes(a.status));
      if (!liste.length) inhalt.append(h('p', { class: 'leer' }, 'Noch keine Aufträge. Erzähl im Chat, was du dir wünschst.'));
      const reihen = ['frage', 'test', 'bereit', 'arbeit', 'ok', 'go', 'zurueck', 'neu'];
      offenL.sort((a, b) => reihen.indexOf(a.status) - reihen.indexOf(b.status));
      for (const a of offenL) inhalt.append(auftragKarte(sp, a));
      if (fertig.length) {
        const d = h('details', {}, h('summary', { class: 'gruppe' }, `Erledigt (${fertig.length})`));
        for (const a of fertig) d.append(auftragKarte(sp, a));
        inhalt.append(d);
      }
      inhalt.append(losKnopf(() => host));
      if (!sample) inhalt.append(h('button', { class: 'ag-btn leise', type: 'button', onclick: async () => {
        const t = prompt('Neuer Auftrag – was soll Claude tun?', ''); if (t && t.trim()) await sp.neuerAuftrag(rubrikId, t.trim().slice(0, 80), t.trim());
      } }, '+ Auftrag aufschreiben'));
    }
  }

  // ---- Chat mit Claude ----
  const werkzeuge = () => [
    { name: 'auftrag_anlegen', description: 'Legt einen neuen Auftrag für die Entwicklung (Claude) in dieser Rubrik an.',
      inputSchema: { type: 'object', properties: { titel: { type: 'string', description: 'kurzer Titel, max. 80 Zeichen' }, beschreibung: { type: 'string', description: 'genaue Beschreibung: was, wo, wie, bei Fehlern wann/wie' } }, required: ['titel', 'beschreibung'] },
      async execute({ titel, beschreibung }) {
        const id = await sp.neuerAuftrag(rubrikId, titel, beschreibung);
        const w = await wecke(`Neuer Auftrag (${r.title}): „${titel}“`, host);
        verlauf.push({ r: 'info', t: `✓ Auftrag angelegt: „${titel}“` + (w.ok ? ' – Claude legt los.' : `\n${w.text}`), z: jetzt() }); zeichne();
        return { ok: true, id, claude_gestartet: w.ok }; } },
    { name: 'auftrag_ergaenzen', description: 'Ergänzt einen bestehenden Auftrag (per id aus der Liste) um eine Notiz/Änderung. Ist er schon ausgearbeitet, geht er damit zurück an die Entwicklung.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['id', 'text'] },
      async execute({ id, text }) {
        await sp.ergaenze(id, text); const a = sp.stand.docs.get(id);
        const w = await wecke(`Auftrag ergänzt (${r.title}): „${a?.titel || id}“`, host);
        verlauf.push({ r: 'info', t: `✓ Auftrag ergänzt: „${a?.titel || id}“` + (w.ok ? ' – Claude legt los.' : `\n${w.text}`), z: jetzt() }); zeichne();
        return { ok: true, claude_gestartet: w.ok }; } },
    { name: 'auswahl_anbieten', description: 'Zeigt dem Nutzer zu deiner Rückfrage 2–5 Antwort-Knöpfe, damit er nur tippen statt schreiben muss. Nutze das bei JEDER Rückfrage. Die Frage selbst schreibst du trotzdem in deine Antwort.',
      inputSchema: { type: 'object', properties: { optionen: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 5, description: 'Kurze Antworten (je höchstens ca. 6 Wörter), aus Sicht des Nutzers formuliert.' } }, required: ['optionen'] },
      async execute({ optionen }) { naechsteOpts = (optionen || []).map(o => String(o).slice(0, 80)).filter(Boolean).slice(0, 5); return { ok: true }; } },
  ];

  async function sende(vorgabe) {
    const text = (typeof vorgabe === 'string' ? vorgabe : ta.value).trim();
    if (!text || denkt || !sp) return;
    if (typeof vorgabe !== 'string') { ta.value = ''; ta.style.height = ''; }
    naechsteOpts = null;
    verlauf.push({ r: 'du', t: text, z: jetzt() });
    if (!sample) {
      await sp.neuerAuftrag(rubrikId, text.slice(0, 80), text);
      verlauf.push({ r: 'info', t: '✓ Als Auftrag aufgeschrieben.', z: jetzt() });
      await sp.chatSpeichern(rubrikId, verlauf); zeichne(); return;
    }
    denkt = true; entwurf = ''; zeichne();
    // Nachrichten: Anweisung vorn an die erste Nutzer-Nachricht, Rollen abwechselnd
    const msgs = [];
    for (const m of verlauf.slice(-30)) {
      if (m.r === 'info') continue;
      const role = m.r === 'du' ? 'user' : 'assistant';
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n\n' + m.t;
      else msgs.push({ role, content: m.t });
    }
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    msgs[0].content = anweisung(r, auftraege()) + '\n\n---\nNachricht des Nutzers:\n' + msgs[0].content;
    try {
      const res = await sample(msgs, { modelTier: 'default', cache: false, tools: werkzeuge(), onText: ({ text: t }) => { entwurf = t; zeichne(); } });
      verlauf.push({ r: 'agent', t: (res?.text || '').trim() || '(keine Antwort)', z: jetzt(), ...(naechsteOpts?.length ? { o: naechsteOpts } : {}) });
      naechsteOpts = null;
    } catch (e) {
      const c = e?.code;
      if (e?.text) verlauf.push({ r: 'agent', t: e.text, z: jetzt() });
      verlauf.push({ r: 'info', t: c === 'rate_limited' ? 'Gerade zu viele Anfragen – bitte gleich nochmal.' : c === 'not_granted' ? 'Claude darf hier nicht antworten (nicht erlaubt).' : 'Das hat nicht geklappt – bitte nochmal senden.', z: jetzt() });
      if (c === 'not_granted' || c === 'capability_disabled' || c === 'capability_removed') sample = null;
    } finally {
      denkt = false; entwurf = '';
      try { await sp.chatSpeichern(rubrikId, verlauf); } catch { /* egal */ }
      zeichne();
    }
  }
  senden.onclick = sende;
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); sende(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; });

  // ---- Verbinden ----
  speicher().then((s) => {
    if (!s) { status.textContent = 'Online-Speicher nicht erreichbar'; return; }
    sp = s;
    s.abo(() => { if (!denkt) verlauf = clone(s.chat(rubrikId)); zeichne(); });
    zeichne();
  });
  use('sample').then((s) => { if (typeof s === 'function') { sample = s; zeichne(); } });
}

if (document.querySelector('script[data-rubrik]') && !window.__rubrikAgent) {
  window.__rubrikAgent = true;
  if (document.body) starteWidget(); else addEventListener('DOMContentLoaded', starteWidget);
}
