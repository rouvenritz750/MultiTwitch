// Hintergrund der Kommandozentrale (2D-Canvas): Verlauf, Raster, Radarringe, Punkte-Globus und Radar-Schwenk.
// Modi: 'himmel' (Abendhimmel mit Sternen, ziehenden Wolken und Hügeln, animiert), 'radar' (animiert), 'grid' (nur Raster), 'calm' (nur Verlauf), 'off' (einfarbig).
// Hält an, wenn der Tab verborgen ist, und bleibt bei prefers-reduced-motion stehen.
import { mix, rgba } from './settings.js';

export function createBackdrop(canvas) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const D = Math.PI / 180, TAU = Math.PI * 2;
  const land = (la, lo) => Math.sin(lo * 1.7 + 0.5) * Math.cos(la * 2.1) + 0.6 * Math.sin(lo * 3.3 - la * 1.3 + 1) + 0.35 * Math.cos(lo * 5.1 + la * 4.2) > 0.42;
  const pts = [], grid = [];
  for (let lat = -84; lat <= 84; lat += 3.5) {
    const n = Math.max(8, Math.round(104 * Math.cos(lat * D)));
    for (let i = 0; i < n; i++) { const lo = i / n * TAU; if (land(lat * D, lo)) pts.push(lat * D, lo); }
  }
  for (let lat = -60; lat <= 60; lat += 30) for (let i = 0; i < 120; i++) grid.push(lat * D, i / 120 * TAU);
  for (let lo = 0; lo < 360; lo += 30) for (let la = -88; la <= 88; la += 3) grid.push(la * D, lo * D);
  const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random() ** 1.6 * 0.62, r: 0.4 + Math.random() * 1.1, p: Math.random() * TAU, f: 0.6 + Math.random() * 1.6 }));
  const clouds = Array.from({ length: 7 }, (_, i) => ({ x: Math.random(), y: 0.16 + Math.random() * 0.46, w: 0.22 + Math.random() * 0.3, v: 0.004 + Math.random() * 0.007, a: 0.05 + Math.random() * 0.07, s: i }));
  const blips = Array.from({ length: 9 }, () => ({ a: Math.random() * TAU, r: 0.35 + Math.random() * 0.6 }));

  let o = { base: '#1c1838', accent: '#ffb38a', light: false, blip: '#ffb23e', mode: 'himmel', speed: 1, intensity: 1 };
  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, R = 0, layer = null, raf = 0, last = 0, clock = 0, prev = performance.now();

  function build() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const mob = W < 720 || H < 500;
    const wide = W >= 720; // Handy quer: Globus rechts, ohne Gradzahlen
    cx = wide ? W * (H < 500 ? 0.72 : 0.66) : W * 0.5; cy = wide ? H * 0.46 : H * 0.64;
    R = wide ? Math.min(W, H) * (H < 500 ? 0.32 : 0.29) : Math.min(W * 0.4, H * 0.24);
    layer = document.createElement('canvas'); layer.width = canvas.width; layer.height = canvas.height;
    const g = layer.getContext('2d'); g.scale(dpr, dpr);
    const k = o.intensity, ac = o.accent;
    if (o.mode === 'off') { g.fillStyle = o.base; g.fillRect(0, 0, W, H); return; }
    if (o.mode === 'himmel') { himmelBild(g); return; }
    const bg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, Math.max(W, H));
    if (o.light) { bg.addColorStop(0, mix(o.base, '#ffffff', 0.55)); bg.addColorStop(0.5, o.base); bg.addColorStop(1, mix(o.base, '#000000', 0.08)); }
    else { bg.addColorStop(0, mix(mix(o.base, '#ffffff', 0.05), ac, 0.08)); bg.addColorStop(0.45, o.base); bg.addColorStop(1, mix(o.base, '#000000', 0.6)); }
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (o.mode === 'calm') return;
    g.strokeStyle = rgba(ac, (o.light ? 0.09 : 0.045) * k); g.lineWidth = 1; g.beginPath();
    for (let x = cx % 56; x < W; x += 56) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = cy % 56; y < H; y += 56) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();
    if (o.mode === 'radar') {
      g.strokeStyle = rgba(ac, (o.light ? 0.18 : 0.1) * k);
      for (const f of [1.18, 1.5, 1.85]) { g.beginPath(); g.arc(cx, cy, R * f, 0, TAU); g.stroke(); }
      g.setLineDash([2, 6]); g.beginPath();
      g.moveTo(cx - R * 1.95, cy); g.lineTo(cx + R * 1.95, cy); g.moveTo(cx, cy - R * 1.95); g.lineTo(cx, cy + R * 1.95); g.stroke(); g.setLineDash([]);
      if (!mob) {
        g.fillStyle = rgba(ac, (o.light ? 0.6 : 0.35) * Math.min(1, k)); g.font = '11px "Chakra Petch", monospace';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (let a = 0; a < 360; a += 30) g.fillText(String(a).padStart(3, '0'), cx + Math.sin(a * D) * R * 1.95, cy - Math.cos(a * D) * R * 1.95);
      }
    }
    if (!o.light) {
      const vig = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.75);
      vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = vig; g.fillRect(0, 0, W, H);
    }
  }

  // ---------- Abendhimmel ----------
  // Farben aus der Grundfarbe (oben) und der Akzentfarbe (warmes Leuchten am Horizont)
  function himmelFarben() {
    const b = o.base, ac = o.accent;
    if (o.light) return { top: mix(b, '#9cc8f0', 0.55), mid: mix(b, '#ffffff', 0.35), low: mix(ac, '#ffe2c8', 0.65), glow: mix(ac, '#fff3c4', 0.5), hill1: mix(b, '#7aa08a', 0.55), hill2: mix(b, '#5d8a73', 0.7) };
    return { top: mix(b, '#000000', 0.25), mid: mix(b, '#6b3f86', 0.45), low: mix(mix(b, '#c2577a', 0.6), ac, 0.25), glow: ac, hill1: mix(b, '#3a2350', 0.5), hill2: mix(b, '#000000', 0.15) };
  }
  function huegel(g, y0, amp, f1, f2, ph, farbe) {
    g.fillStyle = farbe; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, y0 - amp * (0.6 * Math.sin(x / W * f1 + ph) + 0.4 * Math.sin(x / W * f2 + ph * 2.3)));
    g.lineTo(W, H); g.closePath(); g.fill();
  }
  function himmelBild(g) {
    const c = himmelFarben(), k = o.intensity;
    const v = g.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, c.top); v.addColorStop(0.5, c.mid); v.addColorStop(0.86, c.low); v.addColorStop(1, mix(c.low, c.glow, 0.5));
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    // weiches Leuchten der untergegangenen Sonne
    const sx = W * 0.62, sy = H * 0.9;
    const sun = g.createRadialGradient(sx, sy, 0, sx, sy, Math.max(W, H) * 0.55);
    sun.addColorStop(0, rgba(c.glow, (o.light ? 0.55 : 0.42) * Math.min(1.3, k))); sun.addColorStop(0.35, rgba(c.glow, 0.12 * k)); sun.addColorStop(1, rgba(c.glow, 0));
    g.fillStyle = sun; g.fillRect(0, 0, W, H);
    // zwei Hügelketten am Horizont
    huegel(g, H * 0.9, H * 0.035, 5.2, 11, 0.7, rgba(c.hill1, o.light ? 0.55 : 0.75));
    huegel(g, H * 0.955, H * 0.03, 3.6, 8.5, 2.1, rgba(c.hill2, o.light ? 0.7 : 0.92));
  }
  function himmelZeichnen(t) {
    const k = o.intensity;
    if (!o.light) {
      ctx.fillStyle = '#fff8ec';
      for (const st of stars) {
        ctx.globalAlpha = Math.min(1, (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * st.f + st.p))) * (1 - st.y * 1.2) * k);
        ctx.beginPath(); ctx.arc(st.x * W, st.y * H, st.r, 0, TAU); ctx.fill();
      }
    }
    // weiche Wolken, die langsam vorbeiziehen
    for (const cl of clouds) {
      const w = cl.w * Math.max(W, 420), x = ((cl.x + t * cl.v) % 1.6 - 0.3) * W, y = cl.y * H;
      ctx.globalAlpha = Math.min(1, cl.a * k * (o.light ? 2.2 : 1));
      ctx.fillStyle = o.light ? '#ffffff' : '#ffd9e6';
      // alle Teile als EIN Pfad füllen, damit sich Überlappungen nicht abzeichnen
      ctx.beginPath();
      for (let j = 0; j < 5; j++) {
        const dx = (j - 2) * w * 0.18, dy = Math.sin(j * 1.7 + cl.s) * w * 0.035, r = w * (0.16 + 0.06 * Math.cos(j * 2.1 + cl.s));
        ctx.moveTo(x + dx + r * 1.4, y + dy); ctx.ellipse(x + dx, y + dy, r * 1.4, r * 0.55, 0, 0, TAU);
      }
      ctx.fill('nonzero');
    }
    ctx.globalAlpha = 1;
  }

  function sphere(arr, rot, size, alphaMul, color) {
    const tilt = 0.38, ct = Math.cos(tilt), st = Math.sin(tilt);
    ctx.fillStyle = color;
    for (let i = 0; i < arr.length; i += 2) {
      const la = arr[i], lo = arr[i + 1] + rot, cl = Math.cos(la);
      const x = cl * Math.sin(lo), y = Math.sin(la), z = cl * Math.cos(lo);
      const y2 = y * ct - z * st, z2 = y * st + z * ct;
      if (z2 < 0) continue;
      ctx.globalAlpha = Math.min(1, (0.12 + 0.75 * z2) * alphaMul);
      ctx.fillRect(cx + x * R - size / 2, cy - y2 * R - size / 2, size, size);
    }
  }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(layer, 0, 0, W, H);
    if (o.mode === 'himmel') { himmelZeichnen(t); return; }
    if (o.mode !== 'radar') return;
    const k = o.intensity, ac = o.accent, L = o.light ? 1.6 : 1;
    const glow = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.12);
    glow.addColorStop(0, rgba(ac, 0.05 * k)); glow.addColorStop(1, rgba(ac, 0));
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(ac, 0.28 * k * L); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    const rot = t * 0.06;
    sphere(grid, rot, 1.2, 0.35 * k * L, ac);
    sphere(pts, rot, R > 160 ? 2.4 : 1.8, 0.8 * k * (o.light ? 1.2 : 1), o.light ? ac : mix(ac, '#ffffff', 0.3));
    const a = t * 0.7 - Math.PI / 2, RR = R * 1.85, slices = 28, span = 0.9;
    ctx.fillStyle = ac;
    for (let i = 0; i < slices; i++) {
      const a1 = a - span * i / slices, a0 = a - span * (i + 1) / slices;
      ctx.globalAlpha = Math.min(1, 0.14 * k * (1 - i / slices) ** 1.6);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, RR, a0, a1 + 0.003); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = Math.min(1, 0.55 * k); ctx.strokeStyle = o.light ? ac : mix(ac, '#ffffff', 0.4); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * RR, cy + Math.sin(a) * RR); ctx.stroke();
    for (const b of blips) {
      const behind = ((a - b.a) % TAU + TAU) % TAU, f = Math.max(0, 1 - behind / 3.2);
      if (f <= 0) continue;
      const x = cx + Math.cos(b.a) * b.r * RR, y = cy + Math.sin(b.a) * b.r * RR;
      ctx.globalAlpha = f * 0.9; ctx.fillStyle = o.blip;
      ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
      ctx.globalAlpha = f * 0.35; ctx.strokeStyle = o.blip; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 2.4 + (1 - f) * 10, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Eigene Uhr, damit ein Tempowechsel nicht springt
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return; // ~30 Bilder/s reichen
    clock += Math.min(0.1, (now - prev) / 1000) * o.speed; prev = now; last = now;
    draw(clock);
  }
  const animated = () => (o.mode === 'radar' || o.mode === 'himmel') && !still.matches && !document.hidden;
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (animated()) { prev = performance.now(); raf = requestAnimationFrame(loop); }
    else draw(still.matches ? 1.2 : clock);
  }
  addEventListener('resize', () => { build(); draw(clock); });
  document.addEventListener('visibilitychange', run);
  still.addEventListener('change', run);

  return {
    set(opts) { o = { ...o, ...opts }; build(); run(); },
  };
}
