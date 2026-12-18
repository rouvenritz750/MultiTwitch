// Kommandozentrale: Desktop, Startmenü, Fenster und Taskleiste – alles aus SECTIONS (hub/sections.js) erzeugt.
// Dazu ein System-Fenster "Einstellungen" (#einstellungen), das bewusst nicht in SECTIONS steht.
import { SECTIONS } from './sections.js';
import { icon } from './icons.js';
import { loadSettings, saveSettings, clearSettings, DEFAULTS, theme, settingsBody, readField } from './settings.js';
import { createBackdrop } from './backdrop.js';
import { MODULE, versionOf, TEST } from '../versionen.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mqPhone = matchMedia('(max-width: 720px), (max-height: 500px) and (pointer: coarse)'); // muss zur CSS-Regel passen
const mqCoarse = matchMedia('(pointer: coarse)');
const mqStill = matchMedia('(prefers-reduced-motion: reduce)');
const isPhone = () => mqPhone.matches;
const STORE = 'kommandozentrale.fenster.';
const MIN_W = 320, MIN_H = 220, SNAP_MIN_WIDTH = 1000;
const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

// ---------- Verzeichnis aller Einträge ----------
const SETTINGS = { id: 'einstellungen', title: 'Einstellungen', icon: 'gear', system: 'settings',
  info: 'Farbschema, Hintergrund, Symbol- und Schriftgröße, Uhr.' };
const ENTRIES = new Map([[SETTINGS.id, { entry: SETTINGS, parent: null }]]); // id → { entry, parent }
for (const s of SECTIONS) if (!ENTRIES.has(s.id)) ENTRIES.set(s.id, { entry: s, parent: null });
for (const s of SECTIONS) for (const it of s.items || []) if (!ENTRIES.has(it.id)) ENTRIES.set(it.id, { entry: it, parent: s });
const itemCount = SECTIONS.reduce((n, s) => n + (s.items ? s.items.length : 1), 0);

// Rubrikfarbe für CSS (--c); ohne eigene Farbe → Akzentfarbe des Farbschemas
const colorOf = e => (!e.system && e.color) || 'var(--accent-ink)';
// Symbol: feste Rubrikfarbe oder currentColor (der Behälter setzt color: var(--c))
const ic = e => icon(e.icon, (!e.system && e.color) || 'currentColor');
const kindLabel = e => e.system ? 'System' : e.items ? `Ordner · ${e.items.length} ${e.items.length === 1 ? 'Eintrag' : 'Einträge'}`
  : e.open === 'window' ? 'App · im Fenster' : e.href ? 'App · ganze Seite' : 'In Vorbereitung';

// ---------- Einstellungen ----------
let settings = loadSettings();
const backdrop = createBackdrop($('#bg'));
function applySettings() {
  const t = theme(settings), root = document.documentElement;
  for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
  Object.assign(root.dataset, { light: t.light ? '1' : '0', glass: settings.glass ? '1' : '0', icons: settings.iconSize, scale: settings.scale });
  root.style.colorScheme = t.light ? 'light' : 'dark';
  $('meta[name="theme-color"]')?.setAttribute('content', t.vars['--bg']);
  backdrop.set({ ...t.canvas, mode: settings.anim, speed: settings.speed, intensity: settings.intensity });
  tick();
  for (const w of wins.values()) layout(w);
}
function updateSettings(s) { settings = s; saveSettings(s); applySettings(); }

// ---------- Status & Uhr ----------
const statusEl = $('#status');
const baseStatus = `System bereit · ${SECTIONS.length} Rubriken · ${itemCount} Einträge`;
let statusTimer = 0;
function status(msg) {
  statusEl.innerHTML = `<span class="dot"></span><span class="status-txt">${esc(msg || baseStatus)}</span>`;
  clearTimeout(statusTimer);
  if (msg) statusTimer = setTimeout(() => status(), 6000);
}
function tick() {
  const d = new Date(), t = $('#clock-time');
  t.textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', ...(settings.seconds ? { second: '2-digit' } : {}) });
  t.dateTime = d.toISOString();
  $('#clock-date').textContent = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}
setInterval(tick, 1000);
function readout() {
  const open = [...wins.values()].filter(w => !w.min).length;
  $('#readout').innerHTML = `<div><dt>Rubriken</dt><dd>${SECTIONS.length}</dd></div><div><dt>Einträge</dt><dd>${itemCount}</dd></div><div><dt>Fenster</dt><dd>${open}</dd></div>`;
}
const hintText = () => mqCoarse.matches ? 'Antippen öffnet einen Bereich, lange drücken zeigt Infos.'
  : 'Doppelklick oder <kbd>Enter</kbd> öffnet einen Bereich, Rechtsklick zeigt Infos.';
$('#hint').innerHTML = hintText();
mqCoarse.addEventListener('change', () => { $('#hint').innerHTML = hintText(); });

// ---------- Öffnen ----------
function openEntry(entry, { fromHash = false } = {}) {
  if (!entry) return;
  if (entry.system || entry.items) return openWindow(entry);
  if (entry.href && entry.open === 'window') return openWindow(entry);
  if (entry.href) {
    if (fromHash) { // Deep-Link auf eine Seite: lieber den Ordner zeigen statt sofort wegzuspringen
      const p = ENTRIES.get(entry.id)?.parent;
      if (p) { const w = openWindow(p); w.el.querySelector(`[data-tile="${CSS.escape(entry.id)}"]`)?.classList.add('hl'); return w; }
    }
    status(`${entry.title} wird geladen …`);
    location.href = entry.href;
    return;
  }
  status(`${entry.title}: noch nichts hinterlegt`);
}
const openId = (id, opt) => openEntry(ENTRIES.get(id)?.entry, opt);

// ---------- Desktop-Symbole ----------
const iconsEl = $('#icons');
iconsEl.innerHTML = SECTIONS.map(s => `<li><button type="button" class="dicon" data-id="${esc(s.id)}" style="--c:${esc(colorOf(s))}"
  aria-label="${esc(s.title)} öffnen" title="${esc(s.info || s.title)}">
  <span class="dicon-ico">${ic(s)}</span><span class="dicon-label">${esc(s.title)}</span></button></li>`).join('');

let lastPointer = 'mouse';
addEventListener('pointerdown', e => { lastPointer = e.pointerType || 'mouse'; }, true);
const select = btn => iconsEl.querySelectorAll('.dicon').forEach(b => b.classList.toggle('sel', b === btn));

// Langes Drücken (Touch/Stift) zeigt Infos statt zu öffnen
let press = null, swallowClick = false;
iconsEl.addEventListener('pointerdown', e => {
  const b = e.target.closest('.dicon'); if (!b || e.pointerType === 'mouse') return;
  press = { b, x: e.clientX, y: e.clientY, t: setTimeout(() => { swallowClick = true; select(b); showInfo(b); navigator.vibrate?.(12); }, 480) };
});
const cancelPress = () => { if (press) clearTimeout(press.t); press = null; };
iconsEl.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(); });
iconsEl.addEventListener('pointerup', cancelPress);
iconsEl.addEventListener('pointercancel', cancelPress);
iconsEl.addEventListener('contextmenu', e => {
  const b = e.target.closest('.dicon'); if (!b) return;
  e.preventDefault(); select(b); if (tip.hidden) showInfo(b);
});
iconsEl.addEventListener('click', e => {
  const b = e.target.closest('.dicon'); if (!b) return;
  if (swallowClick) { swallowClick = false; return; }
  select(b);
  if (e.detail === 0 || lastPointer === 'touch' || lastPointer === 'pen') openId(b.dataset.id); // Tastatur oder Touch: sofort öffnen
});
iconsEl.addEventListener('dblclick', e => { const b = e.target.closest('.dicon'); if (b && lastPointer === 'mouse') openId(b.dataset.id); });
iconsEl.addEventListener('keydown', e => {
  const all = [...iconsEl.querySelectorAll('.dicon')], i = all.indexOf(document.activeElement);
  if (i < 0) return;
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const n = all[(i + d + all.length) % all.length]; n.focus(); select(n);
});
$('#desk').addEventListener('click', e => { if (!e.target.closest('.dicon')) select(null); });

// ---------- Info-Karte (langes Drücken / Rechtsklick) ----------
const tip = $('#tip');
let tipFrom = null;
function showInfo(btn) {
  const e = ENTRIES.get(btn.dataset.id)?.entry; if (!e) return;
  tipFrom = btn;
  tip.style.setProperty('--c', colorOf(e));
  tip.innerHTML = `<div class="tip-head"><span class="tip-ico">${ic(e)}</span><div><b id="tip-title">${esc(e.title)}</b><small>${esc(kindLabel(e))}${versionOf(e.id) ? ` · v${esc(versionOf(e.id))}` : ''}</small></div></div>
    ${e.info ? `<p>${esc(e.info)}</p>` : ''}
    ${e.items?.length ? `<ul class="tip-list">${e.items.map(i => `<li style="--c:${esc(colorOf(i))}"><span>${ic(i)}</span>${esc(i.title)}</li>`).join('')}</ul>` : ''}
    <div class="tip-btns"><button type="button" class="btn" data-tip-open>Öffnen</button><button type="button" class="btn ghost" data-tip-close>Schließen</button></div>`;
  tip.hidden = false;
  if (!isPhone()) {
    const r = btn.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.right + 10, y = r.top;
    if (x + tw > innerWidth - 8) x = Math.max(8, r.left - tw - 10);
    y = Math.max(8, Math.min(y, innerHeight - tbHeight() - th - 8));
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  } else { tip.style.left = ''; tip.style.top = ''; }
  $('[data-tip-open]', tip).focus({ preventScroll: true });
}
function hideInfo(refocus) { if (tip.hidden) return; tip.hidden = true; if (refocus) tipFrom?.focus({ preventScroll: true }); }
tip.addEventListener('click', e => {
  if (e.target.closest('[data-tip-close]')) hideInfo(true);
  if (e.target.closest('[data-tip-open]')) { hideInfo(); openId(tipFrom.dataset.id); }
});
addEventListener('pointerdown', e => { if (!tip.hidden && !tip.contains(e.target) && !press) hideInfo(); });

// ---------- Startmenü ----------
const menu = $('#startmenu'), startBtn = $('#startbtn');
$('.startbtn-ico', startBtn).innerHTML = icon('radar', 'currentColor');
$('#setbtn').innerHTML = icon('gear', 'currentColor');
const menuItem = (e, sub) => `<li><button type="button" class="sm-item${sub ? ' sub' : ''}" data-id="${esc(e.id)}" style="--c:${esc(colorOf(e))}">
  <span class="sm-ico">${ic(e)}</span><span class="sm-txt"><b>${esc(e.title)}</b><small>${esc(e.info || kindLabel(e))}</small></span>
  ${e.href && e.open !== 'window' ? `<span class="sm-tag">Seite</span>` : ''}</button></li>`;
menu.innerHTML = `<div class="sm-head"><span class="sm-head-ico">${icon('radar', 'currentColor')}</span><div><b>Kommandozentrale</b><small>Bereich wählen</small></div></div>
  <ul class="sm-list">${SECTIONS.map(s => menuItem(s) + (s.items?.length ? `<li><ul class="sm-sublist">${s.items.map(i => menuItem(i, true)).join('')}</ul></li>` : '')).join('')}</ul>
  <div class="sm-foot">
    <button type="button" class="sm-sys" data-id="einstellungen">${icon('gear', 'currentColor')}Einstellungen</button>
    <button type="button" class="sm-sys sm-closeall">${icon('close', 'currentColor')}Alle Fenster schließen</button></div>`;

function setMenu(open) {
  menu.hidden = !open;
  startBtn.setAttribute('aria-expanded', String(open));
  if (open) { hideInfo(); menu.querySelector('.sm-item')?.focus({ preventScroll: true }); }
}
startBtn.addEventListener('click', () => setMenu(menu.hidden));
menu.addEventListener('click', e => {
  if (e.target.closest('.sm-closeall')) { setMenu(false); [...wins.values()].forEach(w => close(w)); return; }
  const b = e.target.closest('[data-id]');
  if (b) { setMenu(false); openId(b.dataset.id); }
});
menu.addEventListener('keydown', e => {
  const all = [...menu.querySelectorAll('button')], i = all.indexOf(document.activeElement);
  const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); all[(i + d + all.length) % all.length].focus(); }
  if (e.key === 'Home') { e.preventDefault(); all[0].focus(); }
  if (e.key === 'End') { e.preventDefault(); all.at(-1).focus(); }
});
addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !startBtn.contains(e.target)) setMenu(false); });

// ---------- Schnellstart & Einstellungen in der Taskleiste ----------
$('#quick').innerHTML = SECTIONS.map(s => `<button type="button" class="qbtn" data-id="${esc(s.id)}" style="--c:${esc(colorOf(s))}" aria-label="${esc(s.title)} öffnen" title="${esc(s.title)}">${ic(s)}</button>`).join('');
$('#quick').addEventListener('click', e => { const b = e.target.closest('.qbtn'); if (b) openId(b.dataset.id); });
$('#setbtn').addEventListener('click', () => openId(SETTINGS.id));

// ---------- Fenster ----------
const winsEl = $('#wins'), tasksEl = $('#tasks'), snapEl = $('#snap');
const wins = new Map(); // id → { id, entry, el, min, max, snap, pre, geo }
let zTop = 20, active = null;

const tbHeight = () => $('.taskbar').offsetHeight;
const area = () => ({ w: innerWidth, h: innerHeight - tbHeight() });
function loadGeo(id) { try { return JSON.parse(localStorage.getItem(STORE + id)) || null; } catch { return null; } }
function saveGeo(w) { try { localStorage.setItem(STORE + w.id, JSON.stringify({ ...w.geo, max: w.max, snap: w.snap })); } catch { /* privat-modus */ } }
function clampGeo(g) {
  const { w: vw, h: vh } = area();
  g.w = Math.max(Math.min(MIN_W, vw), Math.min(g.w, vw)); g.h = Math.max(Math.min(MIN_H, vh), Math.min(g.h, vh));
  g.x = Math.max(-g.w + 140, Math.min(g.x, vw - 140)); g.y = Math.max(0, Math.min(g.y, vh - 48));
  return g;
}
function snapGeo(side) { const { w: vw, h: vh } = area(), half = Math.round(vw / 2); return { x: side === 'left' ? 0 : vw - half, y: 0, w: half, h: vh }; }
function layout(w) {
  if (w.snap && innerWidth >= SNAP_MIN_WIDTH) w.geo = snapGeo(w.snap);
  const s = w.el.style, g = clampGeo(w.geo);
  s.left = g.x + 'px'; s.top = g.y + 'px'; s.width = g.w + 'px'; s.height = g.h + 'px';
}
function defaultGeo(entry) {
  const n = wins.size % 6, { w: vw, h: vh } = area();
  const [dw, dh] = entry.system ? [600, 720] : entry.items ? [760, 540] : [1040, 700];
  const g = { w: Math.min(dw, vw - 32), h: Math.min(dh, vh - 32) };
  g.x = Math.max(8, Math.min(vw - g.w - 8, (vw - g.w) / 2 + (n - 2) * 28));
  g.y = Math.max(8, Math.min(vh - g.h - 8, (vh - g.h) / 2 + (n - 2) * 24));
  return g;
}

// Handy: ein Verlaufseintrag pro offenem Blatt, damit "Zurück" (Geste/Taste) das Blatt schließt
let popping = false;
function pushBack(id) {
  history.replaceState(null, '', location.pathname + location.search);
  history.pushState({ kz: 1 }, '', '#' + encodeURIComponent(id));
}
addEventListener('popstate', () => {
  popping = true; setTimeout(() => { popping = false; }, 50);
  if (history.state?.kz) return;
  const t = topWindow(); if (!t) return;
  close(t);
  const n = topWindow();
  if (n && isPhone()) pushBack(n.id);
});

function openWindow(entry) {
  let w = wins.get(entry.id);
  if (w) { if (w.min) restore(w); focus(w); w.el.focus({ preventScroll: true }); return w; }
  const parent = ENTRIES.get(entry.id)?.parent;
  const saved = loadGeo(entry.id);
  const geo = saved && saved.w ? { x: saved.x, y: saved.y, w: saved.w, h: saved.h } : defaultGeo(entry);

  const el = document.createElement('section');
  el.className = 'win opening';
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', `wt-${entry.id}`);
  el.style.setProperty('--c', colorOf(entry));
  el.dataset.id = entry.id;
  const crumbs = ['Kommandozentrale', parent?.title, entry.title].filter(Boolean).map(esc).join(' <span>/</span> ');
  const body = entry.system === 'settings' ? settingsBody(settings) + versionsHtml() : entry.items ? folderBody(entry) : appBody(entry);
  el.innerHTML = `<div class="win-frame"><header class="win-bar">
      <button type="button" class="wb wb-back" aria-label="Zurück zum Desktop">${icon('back', 'currentColor')}<span>Zurück</span></button>
      <span class="win-ico">${ic(entry)}</span>
      <div class="win-head"><h2 class="win-title" id="wt-${esc(entry.id)}">${esc(entry.title)}</h2><div class="win-path">${crumbs}</div></div>
      <div class="win-btns">
        <button type="button" class="wb wb-min" aria-label="Minimieren" title="Minimieren">${icon('min', 'currentColor')}</button>
        <button type="button" class="wb wb-max" aria-label="Maximieren" title="Maximieren">${icon('max', 'currentColor')}</button>
        <button type="button" class="wb wb-close" aria-label="Schließen" title="Schließen (Esc)">${icon('close', 'currentColor')}</button>
      </div></header>
    <div class="win-body">${body}</div></div>
    ${DIRS.map(d => `<div class="rz rz-${d}" data-dir="${d}" aria-hidden="true"></div>`).join('')}`;
  winsEl.append(el);

  w = { id: entry.id, entry, el, min: false, max: !!saved?.max, snap: saved?.snap || null, pre: null, geo };
  wins.set(entry.id, w);
  layout(w);
  setMax(w, w.max, false);
  wire(w);
  if (entry.system === 'settings') wireSettings(w);
  el.addEventListener('animationend', () => el.classList.remove('opening'), { once: true });
  if (mqStill.matches) el.classList.remove('opening');
  if (isPhone() && !history.state?.kz) pushBack(entry.id);
  focus(w);
  el.focus({ preventScroll: true });
  setMenu(false); hideInfo();
  status(`${entry.title} geöffnet`);
  renderTasks();
  return w;
}

function folderBody(s) {
  const items = s.items || [];
  const tiles = items.map(it => {
    const mode = it.open === 'window' ? 'Im Fenster' : it.href ? 'Ganze Seite' : 'In Vorbereitung';
    const act = !it.href ? `<button type="button" class="btn" disabled>Bald</button>`
      : it.open === 'window' ? `<button type="button" class="btn" data-open="${esc(it.id)}" aria-label="${esc(it.title)} öffnen">Öffnen</button>`
      : `<a class="btn" href="${esc(it.href)}" aria-label="${esc(it.title)} öffnen">Öffnen ${icon('external', 'currentColor')}</a>`;
    return `<li class="tile" data-tile="${esc(it.id)}" style="--c:${esc(colorOf(it))}">
      <div class="tile-ico">${ic(it)}</div>
      <div class="tile-txt"><h3>${esc(it.title)}</h3><p>${esc(it.info || '')}</p><span class="tags"><span class="tag">${mode}</span>${versionOf(it.id) ? `<span class="tag ver">v${esc(versionOf(it.id))}</span>` : ''}</span></div>
      ${act}</li>`;
  }).join('');
  return `<div class="folder">
    <div class="folder-head"><p>${esc(s.info || '')}</p><span class="count">${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}</span></div>
    ${items.length ? `<ul class="tiles">${tiles}</ul>` : `<p class="empty">Dieser Ordner ist noch leer.</p>`}</div>`;
}

function appBody(e) {
  return `<div class="app">
    <div class="app-bar">
      <span class="app-url" title="${esc(e.href)}">${esc(e.href)}</span>
      <button type="button" class="abtn" data-act="reload" aria-label="Neu laden" title="Neu laden">${icon('reload', 'currentColor')}</button>
      <a class="abtn" href="${esc(e.href)}" aria-label="Als ganze Seite öffnen" title="Als ganze Seite öffnen">${icon('expand', 'currentColor')}<span>Ganze Seite</span></a>
      <a class="abtn" href="${esc(e.href)}" target="_blank" rel="noopener" aria-label="In neuem Tab öffnen" title="In neuem Tab öffnen">${icon('external', 'currentColor')}<span>Neuer Tab</span></a>
    </div>
    <iframe src="${esc(e.href)}" title="${esc(e.title)}" loading="lazy"></iframe></div>`;
}

// Zeiger verfolgen (Maus, Touch, Stift) bis zum Loslassen
function track(target, e, move, end) {
  try { target.setPointerCapture(e.pointerId); } catch { /* schon losgelassen */ }
  document.body.classList.add('dragging');
  const off = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); };
  const up = ev => { off(); document.body.classList.remove('dragging'); end(ev); };
  target.addEventListener('pointermove', move); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
}

function snapZone(ev) {
  if (isPhone() || innerWidth < SNAP_MIN_WIDTH) return null;
  const edge = mqCoarse.matches ? 20 : 6;
  if (ev.clientY <= edge) return 'max';
  if (ev.clientX <= edge) return 'left';
  if (ev.clientX >= innerWidth - edge) return 'right';
  return null;
}
function showSnap(zone) {
  if (!zone) { snapEl.hidden = true; return; }
  const g = zone === 'max' ? { x: 0, y: 0, ...(({ w, h }) => ({ w, h }))(area()) } : snapGeo(zone);
  Object.assign(snapEl.style, { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px', zIndex: zTop });
  snapEl.hidden = false;
}

function wire(w) {
  const { el } = w, bar = $('.win-bar', el);
  el.addEventListener('pointerdown', () => focus(w));
  el.addEventListener('focusin', () => focus(w));
  $('.wb-close', el).addEventListener('click', () => close(w));
  $('.wb-back', el).addEventListener('click', () => close(w));
  $('.wb-min', el).addEventListener('click', () => minimize(w));
  $('.wb-max', el).addEventListener('click', () => setMax(w, !w.max));
  el.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) openId(o.dataset.open);
    if (e.target.closest('[data-act="reload"]')) { const f = $('iframe', el); f.src = f.src; }
  });

  // Titelleiste: verschieben, Doppelklick/-tipp = maximieren, am Rand andocken; auf dem Handy nach unten wischen = schließen
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    focus(w);
    if (isPhone()) return swipe(w, bar, e);
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    let moved = false, zone = null, off = { x: sx - w.geo.x, y: sy - w.geo.y };
    track(bar, e, ev => {
      if (!moved) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        moved = true;
        if (w.max || w.snap) { // aus Vollbild/Andocken lösen, Fenster bleibt unter dem Finger
          const r = el.getBoundingClientRect(), fx = (sx - r.left) / r.width;
          if (w.snap) { w.geo = { ...w.geo, ...(w.pre || defaultGeo(w.entry)) }; w.snap = null; }
          if (w.max) setMax(w, false, false);
          off = { x: fx * w.geo.w, y: Math.min(sy - r.top, 30) };
        }
      }
      w.geo.x = ev.clientX - off.x; w.geo.y = ev.clientY - off.y; layout(w);
      zone = snapZone(ev); showSnap(zone);
    }, () => {
      showSnap(null);
      if (!moved) return tapBar(w);
      if (zone === 'max') setMax(w, true);
      else if (zone) { w.pre = { w: w.geo.w, h: w.geo.h }; w.snap = zone; layout(w); saveGeo(w); }
      else saveGeo(w);
    });
  });

  // Größe ändern an allen Kanten und Ecken
  el.querySelectorAll('.rz').forEach(h => h.addEventListener('pointerdown', e => {
    if (e.button !== 0 || isPhone() || w.max) return;
    e.preventDefault(); e.stopPropagation(); focus(w);
    const d = h.dataset.dir, sx = e.clientX, sy = e.clientY;
    w.snap = null;
    const g0 = { ...w.geo };
    track(h, e, ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy, g = { ...g0 };
      if (d.includes('e')) g.w = Math.max(MIN_W, g0.w + dx);
      if (d.includes('s')) g.h = Math.max(MIN_H, g0.h + dy);
      if (d.includes('w')) { g.w = Math.max(MIN_W, g0.w - dx); g.x = g0.x + g0.w - g.w; }
      if (d.includes('n')) { g.h = Math.max(MIN_H, g0.h - dy); g.y = g0.y + g0.h - g.h; if (g.y < 0) { g.h += g.y; g.y = 0; } }
      w.geo = g; layout(w);
    }, () => saveGeo(w));
  }));
}

function tapBar(w) {
  const now = performance.now();
  if (w.lastTap && now - w.lastTap < 400) { w.lastTap = 0; if (!isPhone()) setMax(w, !w.max); }
  else w.lastTap = now;
}

function swipe(w, bar, e) {
  const sy = e.clientY, t0 = performance.now();
  let dy = 0;
  w.el.classList.add('swiping');
  track(bar, e, ev => { dy = Math.max(0, ev.clientY - sy); w.el.style.transform = dy ? `translateY(${dy}px)` : ''; }, () => {
    w.el.classList.remove('swiping');
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 110 || (dy > 40 && v > 0.6)) close(w, { swipe: true });
    else w.el.style.transform = '';
  });
}

function focus(w) {
  if (active === w && w.el.style.zIndex == zTop) return;
  w.el.style.zIndex = ++zTop;
  active = w;
  for (const o of wins.values()) o.el.classList.toggle('active', o === w);
  history.replaceState(history.state, '', '#' + encodeURIComponent(w.id));
  renderTasks();
}

function topWindow() {
  let best = null;
  for (const w of wins.values()) if (!w.min && (!best || +w.el.style.zIndex > +best.el.style.zIndex)) best = w;
  return best;
}
function afterLeave() {
  const t = topWindow();
  if (t) { focus(t); t.el.focus({ preventScroll: true }); }
  else {
    active = null;
    for (const o of wins.values()) o.el.classList.remove('active');
    history.replaceState(history.state, '', location.pathname + location.search);
    if (history.state?.kz && !popping) history.back();
    (iconsEl.querySelector('.dicon.sel') || iconsEl.querySelector('.dicon'))?.focus({ preventScroll: true });
  }
  renderTasks();
}

function setMax(w, on, save = true) {
  w.max = on;
  w.el.classList.toggle('max', on);
  const b = $('.wb-max', w.el);
  b.innerHTML = icon(on ? 'restore' : 'max', 'currentColor');
  b.setAttribute('aria-label', on ? 'Wiederherstellen' : 'Maximieren'); b.title = b.getAttribute('aria-label');
  if (save) saveGeo(w);
}
function minimize(w) {
  w.min = true; w.el.classList.add('min');
  status(`${w.entry.title} minimiert`);
  afterLeave();
}
function restore(w) { w.min = false; w.el.classList.remove('min'); }
function close(w, { swipe: swiped = false } = {}) {
  if (!wins.has(w.id)) return;
  wins.delete(w.id);
  if (active === w) active = null;
  const done = () => w.el.remove();
  if (mqStill.matches) done();
  else if (swiped) { w.el.style.transition = 'transform .18s ease-in'; w.el.style.transform = 'translateY(100%)'; setTimeout(done, 200); }
  else { w.el.classList.add('closing'); w.el.addEventListener('animationend', done, { once: true }); setTimeout(done, 400); }
  status(`${w.entry.title} geschlossen`);
  afterLeave();
}

function renderTasks() {
  tasksEl.innerHTML = [...wins.values()].map(w => `<button type="button" class="task${w === active && !w.min ? ' on' : ''}${w.min ? ' is-min' : ''}"
    data-id="${esc(w.id)}" style="--c:${esc(colorOf(w.entry))}" aria-pressed="${w === active && !w.min}" aria-label="${esc(w.entry.title)}${w.min ? ' (minimiert)' : ''}" title="${esc(w.entry.title)}">
    <span class="task-ico">${ic(w.entry)}</span><span class="task-txt">${esc(w.entry.title)}</span></button>`).join('');
  $('#setbtn').classList.toggle('on', wins.has(SETTINGS.id));
  readout();
}
tasksEl.addEventListener('click', e => {
  const b = e.target.closest('.task'); if (!b) return;
  const w = wins.get(b.dataset.id); if (!w) return;
  if (w.min) { restore(w); if (isPhone() && !history.state?.kz) pushBack(w.id); focus(w); w.el.focus({ preventScroll: true }); }
  else if (w === active) minimize(w);
  else { focus(w); w.el.focus({ preventScroll: true }); }
});

// Klick in ein iframe holt dessen Fenster nach vorn
addEventListener('blur', () => setTimeout(() => {
  const f = document.activeElement;
  if (f?.tagName === 'IFRAME') { const w = wins.get(f.closest('.win')?.dataset.id); if (w) focus(w); }
}));

addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!tip.hidden) { hideInfo(true); return; }
  if (!menu.hidden) { setMenu(false); startBtn.focus(); return; }
  const t = topWindow(); if (t) { e.preventDefault(); close(t); }
});

addEventListener('resize', () => { for (const w of wins.values()) layout(w); if (!tip.hidden) hideInfo(); });

// ---------- Versionen (versionen.js) ----------
function versionsHtml() {
  return `<section class="set-group versions"><h3>Versionen</h3>
    <p class="hint">Jeder Bereich hat eine eigene Nummer. Auf eine ältere Version zurückspringen: Claude die Nummer sagen.</p>
    ${Object.entries(MODULE).map(([id, m]) => `<details class="ver-item"><summary><b>${esc(m.name)}</b><span class="tag ver">v${esc(m.version)}</span><small>${esc(m.datum)}</small></summary>
      <ol class="ver-log">${m.verlauf.map(r => `<li><b>${esc(r.v)}</b> <small>${esc(r.datum)}</small><br>${esc(r.text)}</li>`).join('')}</ol></details>`).join('')}
  </section>`;
}
{ const t = document.querySelector('.brand-title'); if (t && versionOf('zentrale')) t.insertAdjacentHTML('beforeend', ` <span class="brand-ver">v${esc(versionOf('zentrale'))}</span>`); }
if (TEST) { document.body.classList.add('is-test'); document.title = 'TEST · ' + document.title;
  document.body.insertAdjacentHTML('afterbegin', '<div class="test-flag" role="note">TESTVERSION – Änderungen hier sind noch nicht live</div>'); }

// ---------- Einstellungen-Fenster ----------
function renderSettings(w, focusSel) {
  const body = $('.win-body', w.el), st = body.scrollTop;
  body.innerHTML = settingsBody(settings) + versionsHtml();
  body.scrollTop = st;
  syncSettings(w);
  if (focusSel) body.querySelector(focusSel)?.focus({ preventScroll: true });
}
function syncSettings(w) {
  const f = $('.settings', w.el); if (!f) return;
  $('[data-field="speed"]', f).disabled = !['radar', 'himmel'].includes(settings.anim);
  $('[data-field="intensity"]', f).disabled = settings.anim === 'calm' || settings.anim === 'off';
}
function wireSettings(w) {
  const body = $('.win-body', w.el);
  syncSettings(w);
  body.addEventListener('submit', e => e.preventDefault());
  body.addEventListener('input', e => {
    const t = e.target; if (t.type !== 'color') return;
    updateSettings(readField(settings, t));
    const c = body.querySelector(`[data-clear="${t.name}"]`); if (c) c.disabled = false;
  });
  body.addEventListener('change', e => {
    const t = e.target; if (!t.name || t.type === 'color') return;
    updateSettings(readField(settings, t));
    if (t.name === 'theme') renderSettings(w, `[name="theme"][value="${t.value}"]`);
    else syncSettings(w);
  });
  body.addEventListener('click', e => {
    const c = e.target.closest('[data-clear]');
    if (c) { updateSettings({ ...settings, [c.dataset.clear]: '' }); renderSettings(w, `#set-${c.dataset.clear}`); return; }
    const r = e.target.closest('[data-reset]');
    if (!r) return;
    if (!r.dataset.armed) {
      r.dataset.armed = '1'; r.textContent = 'Wirklich? Nochmal tippen';
      setTimeout(() => { if (r.isConnected) { delete r.dataset.armed; r.textContent = 'Zurücksetzen'; } }, 4000);
      return;
    }
    resetAll(); renderSettings(w, '[data-reset]');
  });
}
function resetAll() {
  clearSettings();
  try { Object.keys(localStorage).filter(k => k.startsWith(STORE)).forEach(k => localStorage.removeItem(k)); } catch { /* egal */ }
  settings = { ...DEFAULTS };
  for (const w of wins.values()) { w.snap = null; w.pre = null; setMax(w, false, false); }
  let i = 0;
  for (const w of wins.values()) { w.geo = defaultGeo(w.entry); w.geo.x += i * 24; w.geo.y += i * 24; i++; layout(w); }
  applySettings();
  status('Einstellungen zurückgesetzt');
}

// ---------- Hash-Links (index.html#spiele, #einstellungen) ----------
function fromHash() {
  if (popping) return;
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && ENTRIES.has(id)) openId(id, { fromHash: true });
}
addEventListener('hashchange', fromHash);

status();
applySettings();
renderTasks();
fromHash();
