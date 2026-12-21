// Einstellungen der Kommandozentrale: Vorlagen, Speichern in localStorage, Farbberechnung und das Formular.
// Das Fenster "Einstellungen" ist ein System-Fenster (#einstellungen) und gehört nicht zu SECTIONS.

export const PRESETS = {
  pastell: { name: 'Pastell',     bg: '#ece3f5', accent: '#d9577f' },
  abend:   { name: 'Abendhimmel', bg: '#1c1838', accent: '#ffb38a' },
  nacht:   { name: 'Nachtblau', bg: '#071722', accent: '#4fd8ff' },
  tiefsee: { name: 'Tiefsee',   bg: '#03201f', accent: '#3ee0c1' },
  graphit: { name: 'Graphit',   bg: '#141719', accent: '#ffb23e' },
  violett: { name: 'Violett',   bg: '#140f2b', accent: '#b18cff' },
  wald:    { name: 'Wald',      bg: '#0b1d13', accent: '#7ee08a' },
  hell:    { name: 'Hell',      bg: '#dde7ed', accent: '#0a84c6' },
};

const CHOICES = {
  anim: [['himmel', 'Himmel'], ['radar', 'Radar'], ['grid', 'Nur Raster'], ['calm', 'Ruhig'], ['off', 'Aus']],
  speed: [['0.5', 'Langsam'], ['1', 'Normal'], ['1.8', 'Schnell']],
  intensity: [['0.6', 'Dezent'], ['1', 'Normal'], ['1.5', 'Kräftig']],
  iconSize: [['s', 'Klein'], ['m', 'Mittel'], ['l', 'Groß']],
  scale: [['normal', 'Normal'], ['gross', 'Groß']],
};

export const DEFAULTS = {
  theme: 'pastell', bg: '', accent: '', anim: 'himmel', speed: 1, intensity: 1,
  iconSize: 'm', scale: 'normal', glass: true, seconds: true,
};
const KEY = 'kommandozentrale.einstellungen';
const isHex = v => /^#[0-9a-f]{6}$/i.test(v);

/** Gespeicherte Einstellungen laden; ungültige Werte fallen auf die Vorgabe zurück. */
export function loadSettings() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* kaputt → Vorgabe */ }
  return sanitize(raw);
}
export function sanitize(raw) {
  const s = { ...DEFAULTS };
  // v2: freundlicher Pastell-Himmel statt Radar – alte Vorgabe (Nachtblau + Radar) einmal umstellen
  if (raw.v !== 2) { if (!raw.theme || raw.theme === 'nacht') raw = { ...raw, theme: 'pastell', bg: '', accent: '' }; if (!raw.anim || raw.anim === 'radar') raw = { ...raw, anim: 'himmel' }; }
  if (PRESETS[raw.theme]) s.theme = raw.theme;
  if (isHex(raw.bg)) s.bg = raw.bg.toLowerCase();
  if (isHex(raw.accent)) s.accent = raw.accent.toLowerCase();
  for (const k of ['anim', 'speed', 'intensity', 'iconSize', 'scale']) {
    const v = String(raw[k]);
    if (CHOICES[k].some(([x]) => x === v)) s[k] = k === 'speed' || k === 'intensity' ? +v : v;
  }
  if (typeof raw.glass === 'boolean') s.glass = raw.glass;
  if (typeof raw.seconds === 'boolean') s.seconds = raw.seconds;
  return s;
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify({ ...s, v: 2 })); } catch { /* privat-modus */ } }
export function clearSettings() { try { localStorage.removeItem(KEY); } catch { /* egal */ } }

// ---------- Farben ----------
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
export function lum(h) {
  const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function ensureContrast(c, bg, ratio) {
  const to = lum(bg) > 0.35 ? '#000000' : '#ffffff';
  for (let i = 0; i < 25 && contrast(c, bg) < ratio; i++) c = mix(c, to, 0.12);
  return c;
}

/** Berechnet aus den Einstellungen alle CSS-Variablen und die Farben für den Hintergrund. */
export function theme(s) {
  const p = PRESETS[s.theme] || PRESETS.pastell;
  const raw = s.bg || p.bg, accent = s.accent || p.accent;
  const light = lum(raw) > 0.3;
  // Grundfarbe so weit aufhellen/abdunkeln, dass Text darauf sicher lesbar bleibt
  let base = raw;
  for (let i = 0; i < 40; i++) {
    if (light ? lum(base) >= 0.55 : lum(base) <= 0.035) break;
    base = mix(base, light ? '#ffffff' : '#000000', 0.1);
  }
  let panel = light ? mix(base, '#ffffff', 0.78) : mix(mix(base, '#ffffff', 0.045), accent, 0.035);
  for (let i = 0; i < 20 && !light && lum(panel) > 0.03; i++) panel = mix(panel, '#000000', 0.12);
  const ink = light ? '#0d1a22' : '#eef6f9';
  const accentInk = ensureContrast(accent, panel, 4.5);
  const a = s.glass ? (light ? 0.86 : 0.86) : 1;
  const vars = {
    '--bg': base, '--accent': accent, '--accent-ink': accentInk,
    '--ink': ink, '--dim': light ? '#34495a' : '#a9bdc7', '--faint': light ? '#4d6476' : '#8299a5',
    '--panel-solid': panel, '--panel': rgba(panel, a), '--panel-2': mix(panel, light ? '#000000' : '#ffffff', 0.05),
    '--menu-bg': rgba(panel, s.glass ? 0.95 : 1),
    '--bar1': light ? mix(panel, '#ffffff', 0.5) : mix(panel, '#ffffff', 0.05),
    '--bar2': light ? mix(panel, '#000000', 0.05) : mix(base, '#000000', 0.35),
    '--line': rgba(accentInk, light ? 0.32 : 0.16), '--line-strong': rgba(accentInk, light ? 0.6 : 0.38),
    '--badge1': light ? '#1d3547' : mix(panel, '#ffffff', 0.06), '--badge2': light ? '#0f2030' : mix(panel, '#000000', 0.3),
    '--cpct': light ? '58%' : '100%',
    '--label-shadow': light ? '0 1px 2px rgba(255,255,255,.9), 0 0 8px rgba(255,255,255,.85)' : '0 1px 3px #000, 0 0 8px #000',
    '--label-bg': rgba(panel, light ? 0.72 : 0.5),
    '--blur': s.glass ? '12px' : '0px',
    '--shadow': light ? '0 18px 50px rgba(20,40,60,.28)' : '0 24px 60px rgba(0,0,0,.55)',
    '--hover': light ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.07)',
  };
  return { vars, light, canvas: { base, accent: light ? accentInk : accent, light, blip: light ? '#b05f00' : '#ffb23e' } };
}

// ---------- Formular ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const seg = (name, label, value) => `<fieldset class="seg" data-field="${name}"><legend>${label}</legend><div class="seg-opts">
  ${CHOICES[name].map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${String(value) === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
const sw = (name, label, on, hint) => `<label class="switch"><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span>
  <input type="checkbox" name="${name}" role="switch"${on ? ' checked' : ''}><i aria-hidden="true"></i></label>`;

export function settingsBody(s) {
  const p = PRESETS[s.theme] || PRESETS.nacht;
  return `<form class="settings" autocomplete="off">
  <section class="set-group"><h3>Farbschema</h3>
    <div class="presets" role="radiogroup" aria-label="Vorlage">
      ${Object.entries(PRESETS).map(([id, q]) => `<label class="preset"><input type="radio" name="theme" value="${id}"${s.theme === id ? ' checked' : ''}>
        <span class="swatch" style="--sw-bg:${q.bg};--sw-ac:${q.accent}" aria-hidden="true"></span><span class="preset-name">${esc(q.name)}</span></label>`).join('')}
    </div>
    <div class="colors">
      <div class="color-row"><label for="set-bg">Hintergrundfarbe</label>
        <input type="color" id="set-bg" name="bg" value="${s.bg || p.bg}">
        <button type="button" class="mini" data-clear="bg"${s.bg ? '' : ' disabled'}>Wie Vorlage</button></div>
      <div class="color-row"><label for="set-accent">Akzentfarbe</label>
        <input type="color" id="set-accent" name="accent" value="${s.accent || p.accent}">
        <button type="button" class="mini" data-clear="accent"${s.accent ? '' : ' disabled'}>Wie Vorlage</button></div>
    </div>
    <p class="hint">Eigene Farben werden bei Bedarf heller oder dunkler gemacht, damit alles lesbar bleibt. Eine helle Hintergrundfarbe schaltet auf das helle Schema.</p>
  </section>
  <section class="set-group"><h3>Hintergrund</h3>
    ${seg('anim', 'Animation', s.anim)}
    ${seg('speed', 'Tempo', String(s.speed))}
    ${seg('intensity', 'Stärke', String(s.intensity))}
  </section>
  <section class="set-group"><h3>Darstellung</h3>
    ${seg('iconSize', 'Symbolgröße', s.iconSize)}
    ${seg('scale', 'Schriftgröße', s.scale)}
    ${sw('glass', 'Glas-Effekt', s.glass, 'Fenster leicht durchscheinend')}
    ${sw('seconds', 'Sekunden in der Uhr', s.seconds)}
  </section>
  <section class="set-group"><h3>Zurücksetzen</h3>
    <p class="hint">Stellt alle Einstellungen und die gemerkten Fensterpositionen auf den Anfang zurück.</p>
    <button type="button" class="btn danger" data-reset>Zurücksetzen</button>
  </section>
</form>`;
}

/** Liest einen geänderten Formularwert und gibt die neuen Einstellungen zurück. */
export function readField(s, el) {
  const n = { ...s };
  if (el.name === 'theme') { n.theme = el.value; n.bg = ''; n.accent = ''; }
  else if (el.name === 'bg' || el.name === 'accent') n[el.name] = el.value.toLowerCase();
  else if (el.type === 'checkbox') n[el.name] = el.checked;
  else if (el.name in CHOICES) n[el.name] = el.name === 'speed' || el.name === 'intensity' ? +el.value : el.value;
  return sanitize({ ...n, v: 2 });
}
