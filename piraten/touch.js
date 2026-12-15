// Touch-Steuerung für Handy und Tablet: virtueller Joystick (links), Wischen dreht die Kamera,
// zwei Finger zoomen, große Knöpfe rechts unten. Schreibt in dasselbe Eingabe-Objekt wie Tastatur und Maus
// (game.js liest `tin` in readKeys) und ruft für Knöpfe die Aktionen aus game.js auf.
import { G } from './ctx.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Touch-Gerät? Grober Zeiger (Handy/Tablet) oder Touch ohne feine Maus
export function detectTouch() {
  const mm = q => !!globalThis.matchMedia?.(q).matches;
  return mm('(pointer: coarse)') || (('ontouchstart' in globalThis || navigator.maxTouchPoints > 0) && !mm('(pointer: fine)'));
}

export function setTouchMode(on) {
  if (G.touch === on) return;
  G.touch = on;
  document.body.classList.toggle('touch', on);
  G.changed?.();
}

// tin: { joy, x, y, run, action, buildAt } – wird von game.js gelesen
export function initTouch({ canvas, tin, cam, PITCH, DIST, tap, buildTap, act }) {
  // Seite selbst nicht zoomen/scrollen lassen (iOS-Gesten, Doppeltipp, Long-Press-Menü)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', e => { if (G.touch && !e.target.closest('input, textarea')) e.preventDefault(); });
  // erster echter Fingertipp schaltet (z. B. am Touch-Laptop) auf Touch-Bedienung um
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouchMode(true); }, true);

  /* ---------- Joystick ---------- */
  const zone = $('joyzone'), base = $('joy'), knob = $('joyknob');
  const R = 56;
  let joyId = null, jx = 0, jy = 0;
  const home = () => { base.style.left = ''; base.style.top = ''; base.classList.remove('on'); knob.style.transform = ''; };
  const joyMove = (cx, cy) => {
    let dx = cx - jx, dy = cy - jy;
    const len = Math.hypot(dx, dy);
    tin.run = len > R * 1.05;
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.hypot(dx, dy) / R;
    if (m < 0.15) { tin.x = 0; tin.y = 0; return; }
    tin.x = dx / R; tin.y = -dy / R;
  };
  zone.addEventListener('pointerdown', e => {
    if (joyId !== null) return;
    e.preventDefault();
    zone.setPointerCapture(e.pointerId);
    joyId = e.pointerId; jx = e.clientX; jy = e.clientY;
    base.classList.add('on'); base.style.left = jx + 'px'; base.style.top = jy + 'px';
    tin.joy = true; tin.buildAt = null; joyMove(jx, jy);
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e.clientX, e.clientY); });
  const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; tin.joy = false; tin.x = tin.y = 0; tin.run = false; home(); };
  zone.addEventListener('pointerup', joyEnd);
  zone.addEventListener('pointercancel', joyEnd);

  /* ---------- Kamera: Wischen dreht, zwei Finger zoomen, Tippen zielt ---------- */
  const pts = new Map();
  let pinch = null;
  const span = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    $('tmenu').hidden = true;
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), drag: false });
    if (pts.size === 2) { pinch = { d: span(), dist: cam.dist }; for (const p of pts.values()) p.drag = true; }
  });
  canvas.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pinch && pts.size >= 2) { cam.dist = clamp(pinch.dist * pinch.d / span(), ...DIST); return; }
    if (!p.drag && Math.hypot(p.x - p.sx, p.y - p.sy) > 9) p.drag = true;
    if (p.drag) {
      cam.yaw -= dx * 0.008;
      cam.pitch = clamp(cam.pitch + dy * 0.006, ...PITCH);
    }
  });
  const camEnd = e => {
    const p = pts.get(e.pointerId); if (!p) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (e.type === 'pointercancel' || p.drag || performance.now() - p.t > 450) return;
    (G.isBuilding?.() ? buildTap : tap)(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', camEnd);
  canvas.addEventListener('pointercancel', camEnd);

  /* ---------- Knöpfe ---------- */
  const actBtn = $('tb-act');
  const actOff = e => { if (e.pointerId === actBtn._pid) { actBtn._pid = null; tin.action = false; actBtn.classList.remove('down'); } };
  actBtn.addEventListener('pointerdown', e => {
    e.preventDefault(); actBtn.setPointerCapture(e.pointerId); actBtn._pid = e.pointerId;
    tin.action = true; actBtn.classList.add('down'); act();
  });
  actBtn.addEventListener('pointerup', actOff);
  actBtn.addEventListener('pointercancel', actOff);
  actBtn.addEventListener('lostpointercapture', actOff);
  // Menü (Dorf, Skills, Hilfe)
  $('tb-menu').addEventListener('click', () => { const m = $('tmenu'); m.hidden = !m.hidden; });
  $('tmenu').addEventListener('click', e => { if (e.target.closest('button, a')) $('tmenu').hidden = true; });
}

// Knöpfe an die Lage anpassen (jedes Bild aufgerufen, ändert das DOM nur bei Änderungen)
const last = {};
const set = (key, el, fn, val) => { if (last[key] !== val) { last[key] = val; fn(el, val); } };
export function updateTouchHud(s) {
  if (!G.touch) return;
  const body = document.body;
  set('bld', body, (el, v) => el.classList.toggle('tbuilding', v), !!s.building);
  set('win', body, (el, v) => el.classList.toggle('twin', v), !!s.win);
  set('use', $('tb-use'), (el, v) => { el.hidden = !v; el.querySelector('span').textContent = v || ''; }, s.use || '');
  set('act', $('tb-act'), (el, v) => { const [ic, tx] = v.split('|'); el.querySelector('i').textContent = ic; el.querySelector('span').textContent = tx; }, s.act);
  set('eat', $('tb-eat'), (el, v) => el.classList.toggle('off', !v), !!s.food);
  set('ok', $('tb-place'), (el, v) => el.classList.toggle('off', !v), !!s.buildOk);
  set('glow', $('tb-menu'), (el, v) => el.classList.toggle('glow', v), !!s.glow);
  set('pts', $('tm-skills'), (el, v) => { el.innerHTML = `Skills${v > 0 ? ` <em class="pts">${v}</em>` : ''}`; }, s.pts);
  set('tier', $('tm-village'), (el, v) => { el.textContent = v; }, s.tier);
}
