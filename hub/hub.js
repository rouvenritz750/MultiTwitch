// Kommandozentrale: Desktop, Startmenü, Fenster und Taskleiste – alles aus SECTIONS (hub/sections.js) erzeugt.
import { SECTIONS } from './sections.js';
import { icon } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mqMobile = matchMedia('(max-width: 720px)');
const mqStill = matchMedia('(prefers-reduced-motion: reduce)');
const isMobile = () => mqMobile.matches;
const ACCENT = '#4fd8ff';
const STORE = 'kommandozentrale.fenster.';

// ---------- Verzeichnis aller Einträge (Rubriken und ihre Einträge) ----------
const ENTRIES = new Map(); // id → { entry, parent }
for (const s of SECTIONS) if (!ENTRIES.has(s.id)) ENTRIES.set(s.id, { entry: s, parent: null });
for (const s of SECTIONS) for (const it of s.items || []) if (!ENTRIES.has(it.id)) ENTRIES.set(it.id, { entry: it, parent: s });
const itemCount = SECTIONS.reduce((n, s) => n + (s.items ? s.items.length : 1), 0);

const colorOf = e => e.color || ACCENT;
const kindLabel = e => e.items ? `Ordner · ${e.items.length} ${e.items.length === 1 ? 'Eintrag' : 'Einträge'}`
  : e.open === 'window' ? 'App · im Fenster' : e.href ? 'App · ganze Seite' : 'In Vorbereitung';

// ---------- Status & Uhr ----------
const statusEl = $('#status');
const baseStatus = `System bereit · ${SECTIONS.length} Rubriken · ${itemCount} Einträge`;
let statusTimer = 0;
function status(msg) {
  statusEl.innerHTML = `<span class="dot"></span>${esc(msg || baseStatus)}`;
  clearTimeout(statusTimer);
  if (msg) statusTimer = setTimeout(() => status(), 6000);
}
status();

function tick() {
  const d = new Date();
  $('#clock-time').textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('#clock-time').dateTime = d.toISOString();
  $('#clock-date').textContent = d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}
tick(); setInterval(tick, 1000);

function readout() {
  const open = [...wins.values()].filter(w => !w.min).length;
  $('#readout').innerHTML = `<div><dt>Rubriken</dt><dd>${SECTIONS.length}</dd></div><div><dt>Einträge</dt><dd>${itemCount}</dd></div><div><dt>Fenster</dt><dd>${open}</dd></div>`;
}

// ---------- Öffnen ----------
function openEntry(entry, { fromHash = false } = {}) {
  if (!entry) return;
  if (entry.items) return openWindow(entry);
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
  <span class="dicon-ico">${icon(s.icon, colorOf(s))}</span><span class="dicon-label">${esc(s.title)}</span></button></li>`).join('');

let lastPointer = 'mouse';
addEventListener('pointerdown', e => { lastPointer = e.pointerType; }, true);
const select = btn => iconsEl.querySelectorAll('.dicon').forEach(b => b.classList.toggle('sel', b === btn));
iconsEl.addEventListener('click', e => {
  const b = e.target.closest('.dicon'); if (!b) return;
  select(b);
  if (e.detail === 0 || lastPointer === 'touch' || lastPointer === 'pen') openId(b.dataset.id); // Tastatur oder Touch: sofort öffnen
});
iconsEl.addEventListener('dblclick', e => { const b = e.target.closest('.dicon'); if (b) openId(b.dataset.id); });
iconsEl.addEventListener('keydown', e => {
  const all = [...iconsEl.querySelectorAll('.dicon')], i = all.indexOf(document.activeElement);
  if (i < 0) return;
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const n = all[(i + d + all.length) % all.length]; n.focus(); select(n);
});
$('#desk').addEventListener('click', e => { if (!e.target.closest('.dicon')) select(null); });

// ---------- Startmenü ----------
const menu = $('#startmenu'), startBtn = $('#startbtn');
$('.startbtn-ico', startBtn).innerHTML = icon('radar', ACCENT);
const menuItem = (e, sub) => `<li><button type="button" class="sm-item${sub ? ' sub' : ''}" data-id="${esc(e.id)}" style="--c:${esc(colorOf(e))}">
  <span class="sm-ico">${icon(e.icon, colorOf(e))}</span><span class="sm-txt"><b>${esc(e.title)}</b><small>${esc(e.info || kindLabel(e))}</small></span>
  ${e.href && e.open !== 'window' ? `<span class="sm-tag">Seite</span>` : ''}</button></li>`;
menu.innerHTML = `<div class="sm-head">${icon('radar', ACCENT)}<div><b>Kommandozentrale</b><small>Rubrik wählen</small></div></div>
  <ul class="sm-list">${SECTIONS.map(s => menuItem(s) + (s.items?.length ? `<li><ul class="sm-sublist">${s.items.map(i => menuItem(i, true)).join('')}</ul></li>` : '')).join('')}</ul>
  <div class="sm-foot"><button type="button" class="sm-closeall">${icon('close', '#9fb6c2')}Alle Fenster schließen</button></div>`;

function setMenu(open) {
  menu.hidden = !open;
  startBtn.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('.sm-item')?.focus();
}
startBtn.addEventListener('click', () => setMenu(menu.hidden));
menu.addEventListener('click', e => {
  const b = e.target.closest('.sm-item');
  if (b) { setMenu(false); openId(b.dataset.id); return; }
  if (e.target.closest('.sm-closeall')) { setMenu(false); [...wins.values()].forEach(close); }
});
menu.addEventListener('keydown', e => {
  const all = [...menu.querySelectorAll('button')], i = all.indexOf(document.activeElement);
  const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); all[(i + d + all.length) % all.length].focus(); }
  if (e.key === 'Home') { e.preventDefault(); all[0].focus(); }
  if (e.key === 'End') { e.preventDefault(); all.at(-1).focus(); }
});
addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !startBtn.contains(e.target)) setMenu(false); });

// ---------- Schnellstart in der Taskleiste ----------
$('#quick').innerHTML = SECTIONS.map(s => `<button type="button" class="qbtn" data-id="${esc(s.id)}" aria-label="${esc(s.title)} öffnen" title="${esc(s.title)}">${icon(s.icon, colorOf(s))}</button>`).join('');
$('#quick').addEventListener('click', e => { const b = e.target.closest('.qbtn'); if (b) openId(b.dataset.id); });

// ---------- Fenster ----------
const winsEl = $('#wins'), tasksEl = $('#tasks');
const wins = new Map(); // id → { id, entry, el, min, max, geo }
let zTop = 20, active = null;

const tbHeight = () => $('.taskbar').offsetHeight;
function loadGeo(id) { try { return JSON.parse(localStorage.getItem(STORE + id)) || null; } catch { return null; } }
function saveGeo(w) { try { localStorage.setItem(STORE + w.id, JSON.stringify({ ...w.geo, max: w.max })); } catch { /* privat-modus */ } }
function clampGeo(g) {
  const vw = innerWidth, vh = innerHeight - tbHeight();
  g.w = Math.max(320, Math.min(g.w, vw - 16)); g.h = Math.max(220, Math.min(g.h, vh - 16));
  g.x = Math.max(-g.w + 140, Math.min(g.x, vw - 140)); g.y = Math.max(0, Math.min(g.y, vh - 44));
  return g;
}
function applyGeo(w) {
  const s = w.el.style, g = clampGeo(w.geo);
  s.left = g.x + 'px'; s.top = g.y + 'px'; s.width = g.w + 'px'; s.height = g.h + 'px';
}

function openWindow(entry) {
  let w = wins.get(entry.id);
  if (w) { if (w.min) restore(w); focus(w); return w; }
  const app = !entry.items, c = colorOf(entry), parent = ENTRIES.get(entry.id)?.parent;
  const n = wins.size % 6, vw = innerWidth, vh = innerHeight - tbHeight();
  const dw = app ? 1040 : 760, dh = app ? 700 : 540;
  const saved = loadGeo(entry.id);
  const geo = saved ? { x: saved.x, y: saved.y, w: saved.w, h: saved.h }
    : { w: Math.min(dw, vw - 32), h: Math.min(dh, vh - 32), x: 0, y: 0 };
  if (!saved) { geo.x = Math.max(8, Math.min(vw - geo.w - 8, (vw - geo.w) / 2 + (n - 2) * 28)); geo.y = Math.max(8, Math.min(vh - geo.h - 8, (vh - geo.h) / 2 + (n - 2) * 24)); }

  const el = document.createElement('section');
  el.className = 'win opening';
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', `wt-${entry.id}`);
  el.style.setProperty('--c', c);
  el.dataset.id = entry.id;
  const crumbs = ['Kommandozentrale', parent?.title, entry.title].filter(Boolean).map(esc).join(' <span>/</span> ');
  el.innerHTML = `<header class="win-bar">
      <span class="win-ico">${icon(entry.icon, c)}</span>
      <div class="win-head"><h2 class="win-title" id="wt-${esc(entry.id)}">${esc(entry.title)}</h2><div class="win-path">${crumbs}</div></div>
      <div class="win-btns">
        <button type="button" class="wb wb-min" aria-label="Minimieren" title="Minimieren">${icon('min', 'currentColor')}</button>
        <button type="button" class="wb wb-max" aria-label="Maximieren" title="Maximieren">${icon('max', 'currentColor')}</button>
        <button type="button" class="wb wb-close" aria-label="Schließen" title="Schließen (Esc)">${icon('close', 'currentColor')}</button>
      </div></header>
    <div class="win-body">${app ? appBody(entry) : folderBody(entry)}</div>
    <div class="win-grip" aria-hidden="true"></div>`;
  winsEl.append(el);

  w = { id: entry.id, entry, el, min: false, max: !!saved?.max, geo };
  wins.set(entry.id, w);
  applyGeo(w);
  setMax(w, w.max, false);
  wire(w);
  el.addEventListener('animationend', () => el.classList.remove('opening'), { once: true });
  if (mqStill.matches) el.classList.remove('opening');
  focus(w);
  el.focus({ preventScroll: true });
  status(`${entry.title} geöffnet`);
  renderTasks();
  return w;
}

function folderBody(s) {
  const items = s.items || [];
  const tiles = items.map(it => {
    const c = colorOf(it), mode = it.open === 'window' ? 'Im Fenster' : it.href ? 'Ganze Seite' : 'In Vorbereitung';
    const act = !it.href ? `<button type="button" class="btn" disabled>Bald</button>`
      : it.open === 'window' ? `<button type="button" class="btn" data-open="${esc(it.id)}" aria-label="${esc(it.title)} öffnen">Öffnen</button>`
      : `<a class="btn" href="${esc(it.href)}" aria-label="${esc(it.title)} öffnen">Öffnen ${icon('external', 'currentColor')}</a>`;
    return `<li class="tile" data-tile="${esc(it.id)}" style="--c:${esc(c)}">
      <div class="tile-ico">${icon(it.icon, c)}</div>
      <div class="tile-txt"><h3>${esc(it.title)}</h3><p>${esc(it.info || '')}</p><span class="tag">${mode}</span></div>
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

function wire(w) {
  const { el } = w, bar = $('.win-bar', el);
  el.addEventListener('pointerdown', () => focus(w));
  el.addEventListener('focusin', () => focus(w));
  $('.wb-close', el).addEventListener('click', () => close(w));
  $('.wb-min', el).addEventListener('click', () => minimize(w));
  $('.wb-max', el).addEventListener('click', () => setMax(w, !w.max));
  bar.addEventListener('dblclick', e => { if (!e.target.closest('button') && !isMobile()) setMax(w, !w.max); });
  el.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) openId(o.dataset.open);
    if (e.target.closest('[data-act="reload"]')) { const f = $('iframe', el); f.src = f.src; }
  });

  // Verschieben am Titel
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button') || isMobile() || w.max) return;
    e.preventDefault();
    const sx = e.clientX - w.geo.x, sy = e.clientY - w.geo.y;
    drag(bar, e, ev => { w.geo.x = ev.clientX - sx; w.geo.y = ev.clientY - sy; applyGeo(w); }, () => saveGeo(w));
  });
  // Größe ändern an der Ecke
  const grip = $('.win-grip', el);
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0 || isMobile() || w.max) return;
    e.preventDefault(); e.stopPropagation(); focus(w);
    const sx = e.clientX - w.geo.w, sy = e.clientY - w.geo.h;
    drag(grip, e, ev => { w.geo.w = ev.clientX - sx; w.geo.h = ev.clientY - sy; applyGeo(w); }, () => saveGeo(w));
  });
}

function drag(target, e, move, end) {
  target.setPointerCapture(e.pointerId);
  document.body.classList.add('dragging');
  const up = () => {
    target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up);
    document.body.classList.remove('dragging'); end();
  };
  target.addEventListener('pointermove', move); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
}

function focus(w) {
  if (active === w && w.el.style.zIndex == zTop) return;
  w.el.style.zIndex = ++zTop;
  active = w;
  for (const o of wins.values()) o.el.classList.toggle('active', o === w);
  history.replaceState(null, '', '#' + encodeURIComponent(w.id));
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
    history.replaceState(null, '', location.pathname + location.search);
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
function close(w) {
  wins.delete(w.id);
  if (active === w) active = null;
  const done = () => w.el.remove();
  if (mqStill.matches) done();
  else { w.el.classList.add('closing'); w.el.addEventListener('animationend', done, { once: true }); setTimeout(done, 400); }
  status(`${w.entry.title} geschlossen`);
  afterLeave();
}

function renderTasks() {
  tasksEl.innerHTML = [...wins.values()].map(w => `<button type="button" class="task${w === active && !w.min ? ' on' : ''}${w.min ? ' is-min' : ''}"
    data-id="${esc(w.id)}" style="--c:${esc(colorOf(w.entry))}" aria-pressed="${w === active && !w.min}" title="${esc(w.entry.title)}">
    ${icon(w.entry.icon, colorOf(w.entry))}<span>${esc(w.entry.title)}</span></button>`).join('');
  readout();
}
tasksEl.addEventListener('click', e => {
  const b = e.target.closest('.task'); if (!b) return;
  const w = wins.get(b.dataset.id); if (!w) return;
  if (w.min) { restore(w); focus(w); w.el.focus({ preventScroll: true }); }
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
  if (!menu.hidden) { setMenu(false); startBtn.focus(); return; }
  const t = topWindow(); if (t) { e.preventDefault(); close(t); }
});

addEventListener('resize', () => { for (const w of wins.values()) applyGeo(w); });

// ---------- Hash-Links (index.html#spiele) ----------
function fromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && ENTRIES.has(id)) openId(id, { fromHash: true });
}
addEventListener('hashchange', fromHash);
renderTasks();
fromHash();

// ---------- Hintergrund: Raster, Radar-Schwenk und Punkte-Globus ----------
startBackdrop($('#bg'));

function startBackdrop(canvas) {
  const ctx = canvas.getContext('2d');
  const D = Math.PI / 180, TAU = Math.PI * 2;
  const land = (la, lo) => Math.sin(lo * 1.7 + 0.5) * Math.cos(la * 2.1) + 0.6 * Math.sin(lo * 3.3 - la * 1.3 + 1) + 0.35 * Math.cos(lo * 5.1 + la * 4.2) > 0.42;
  const pts = [], grid = [];
  for (let lat = -84; lat <= 84; lat += 3.5) {
    const n = Math.max(8, Math.round(104 * Math.cos(lat * D)));
    for (let i = 0; i < n; i++) { const lo = i / n * TAU; if (land(lat * D, lo)) pts.push(lat * D, lo); }
  }
  for (let lat = -60; lat <= 60; lat += 30) for (let i = 0; i < 120; i++) grid.push(lat * D, i / 120 * TAU);
  for (let lo = 0; lo < 360; lo += 30) for (let la = -88; la <= 88; la += 3) grid.push(la * D, lo * D);
  const blips = Array.from({ length: 9 }, () => ({ a: Math.random() * TAU, r: 0.35 + Math.random() * 0.6 }));

  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, R = 0, layer = null, raf = 0, last = 0;
  const t0 = performance.now();

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const mob = W < 720;
    cx = mob ? W * 0.5 : W * 0.66; cy = mob ? H * 0.64 : H * 0.47; R = mob ? Math.min(W * 0.4, H * 0.24) : Math.min(W, H) * 0.29;
    // statische Ebene: Verlauf, Raster, Radarringe
    layer = document.createElement('canvas'); layer.width = canvas.width; layer.height = canvas.height;
    const g = layer.getContext('2d'); g.scale(dpr, dpr);
    const bg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.max(W, H));
    bg.addColorStop(0, '#0b2533'); bg.addColorStop(0.45, '#071722'); bg.addColorStop(1, '#03080d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(79,216,255,0.045)'; g.lineWidth = 1; g.beginPath();
    for (let x = (cx % 56); x < W; x += 56) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = (cy % 56); y < H; y += 56) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();
    g.strokeStyle = 'rgba(79,216,255,0.10)';
    for (const k of [1.18, 1.5, 1.85]) { g.beginPath(); g.arc(cx, cy, R * k, 0, TAU); g.stroke(); }
    g.setLineDash([2, 6]); g.beginPath();
    g.moveTo(cx - R * 1.95, cy); g.lineTo(cx + R * 1.95, cy); g.moveTo(cx, cy - R * 1.95); g.lineTo(cx, cy + R * 1.95); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(79,216,255,0.35)'; g.font = '11px "Chakra Petch", monospace';
    if (!mob) for (let a = 0; a < 360; a += 30) {
      const x = cx + Math.sin(a * D) * R * 1.95, y = cy - Math.cos(a * D) * R * 1.95;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(a).padStart(3, '0'), x, y);
    }
    const vig = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);
    draw(mqStill.matches ? 0 : (performance.now() - t0) / 1000);
  }

  function sphere(arr, rot, size, alphaMul, color) {
    const tilt = 0.38, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i < arr.length; i += 2) {
      const la = arr[i], lo = arr[i + 1] + rot, cl = Math.cos(la);
      const x = cl * Math.sin(lo), y = Math.sin(la), z = cl * Math.cos(lo);
      const y2 = y * ct - z * st, z2 = y * st + z * ct;
      if (z2 < 0) continue;
      ctx.globalAlpha = (0.12 + 0.75 * z2) * alphaMul;
      ctx.fillStyle = color;
      ctx.fillRect(cx + x * R - size / 2, cy - y2 * R - size / 2, size, size);
    }
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(layer, 0, 0, W, H);
    // Globus
    const glow = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.12);
    glow.addColorStop(0, 'rgba(79,216,255,0.05)'); glow.addColorStop(1, 'rgba(79,216,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(79,216,255,0.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    const rot = t * 0.06;
    sphere(grid, rot, 1.2, 0.35, '#4fd8ff');
    sphere(pts, rot, R > 160 ? 2.4 : 1.8, 0.8, '#7fe6ff');
    // Radar-Schwenk
    const a = t * 0.7 - Math.PI / 2, RR = R * 1.85, slices = 28, span = 0.9;
    for (let i = 0; i < slices; i++) {
      const a1 = a - span * i / slices, a0 = a - span * (i + 1) / slices;
      ctx.globalAlpha = 0.14 * (1 - i / slices) ** 1.6;
      ctx.fillStyle = '#4fd8ff';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, RR, a0, a1 + 0.003); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 0.55; ctx.strokeStyle = '#8ff0ff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * RR, cy + Math.sin(a) * RR); ctx.stroke();
    for (const b of blips) {
      const behind = ((a - b.a) % TAU + TAU) % TAU, f = Math.max(0, 1 - behind / 3.2);
      if (f <= 0) continue;
      const x = cx + Math.cos(b.a) * b.r * RR, y = cy + Math.sin(b.a) * b.r * RR;
      ctx.globalAlpha = f * 0.9; ctx.fillStyle = '#ffb23e';
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
      ctx.globalAlpha = f * 0.35; ctx.strokeStyle = '#ffb23e'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 2.4 + (1 - f) * 10, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ~30 Bilder/s reichen
    last = now;
    draw((now - t0) / 1000);
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (!document.hidden && !mqStill.matches) raf = requestAnimationFrame(loop);
    else draw(mqStill.matches ? 0 : (performance.now() - t0) / 1000);
  }
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', run);
  mqStill.addEventListener('change', run);
  resize(); run();
}
