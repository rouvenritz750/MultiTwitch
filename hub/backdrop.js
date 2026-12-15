// Hintergrund der Kommandozentrale (2D-Canvas): Verlauf, Raster, Radarringe, Punkte-Globus und Radar-Schwenk.
// Modi: 'radar' (animiert), 'grid' (nur Raster), 'calm' (nur Verlauf), 'off' (einfarbig).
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
  const blips = Array.from({ length: 9 }, () => ({ a: Math.random() * TAU, r: 0.35 + Math.random() * 0.6 }));

  let o = { base: '#071722', accent: '#4fd8ff', light: false, blip: '#ffb23e', mode: 'radar', speed: 1, intensity: 1 };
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
  const animated = () => o.mode === 'radar' && !still.matches && !document.hidden;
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
