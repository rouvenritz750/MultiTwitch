// Symbole der Kommandozentrale: eigene Inline-SVGs im gleichen Linienstil
// (48er Raster, Strich 2,4, runde Enden). Flächen mit class="f" werden leicht in der Akzentfarbe gefüllt.
// Neues Symbol: Eintrag in ICONS ergänzen – der Name kann dann in hub/sections.js als icon benutzt werden.
// Unbekannte Namen zeigen das allgemeine Symbol 'app'.

const ICONS = {
  app: `<rect class="f" x="6" y="8" width="36" height="32" rx="4"/><path d="M6 16h36"/><path d="M11 12h.01M15 12h.01M19 12h.01"/>
    <rect x="12" y="21" width="9" height="7" rx="1.5"/><rect x="27" y="21" width="9" height="7" rx="1.5"/><path d="M12 34h24"/>`,
  folder: `<path class="f" d="M5 13a3 3 0 0 1 3-3h10l4 4h18a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z"/><path d="M5 19h38"/>`,
  gamepad: `<path class="f" d="M15 15h18a9 9 0 0 1 8.6 6.4l2.3 8.4a5 5 0 0 1-8.5 4.6L31.5 30h-15l-3.9 4.4a5 5 0 0 1-8.5-4.6l2.3-8.4A9 9 0 0 1 15 15z"/>
    <path d="M15 20v7M11.5 23.5h7"/><circle cx="31" cy="21.5" r="1.4"/><circle cx="35" cy="25.5" r="1.4"/><path d="M22 22h4"/>`,
  flask: `<path d="M18 6h12"/><path class="f" d="M21 6v12L10 37a4 4 0 0 0 3.5 6h21a4 4 0 0 0 3.5-6L27 18V6"/><path d="M14.5 30h19"/>
    <circle cx="21" cy="36" r="1.5"/><circle cx="27" cy="34" r="1"/>`,
  cube: `<path class="f" d="M24 5l17 9.5v19L24 43 7 33.5v-19z"/><path d="M7 14.5 24 24l17-9.5M24 24v19"/>`,
  printer: `<rect class="f" x="7" y="6" width="34" height="36" rx="3"/><path d="M7 14h34"/><path d="M20 14v4h8v-4M22 18l2 4 2-4"/>
    <path d="M17 36v-8h14v8M12 36h24"/>`,
  ship: `<path d="M24 30V6"/><path class="f" d="M24 9c7 2 11 8 11 17H24z"/><path class="f" d="M24 12c-5 2-8 7-8 14h8z"/><path d="M24 6l-6 2.5 6 2.5"/>
    <path class="f" d="M6 30h36l-5 8H11z"/><path d="M4 43c4 0 4-2 8-2s4 2 8 2 4-2 8-2 4 2 8 2 4-2 8-2"/>`,
  tool: `<path class="f" d="M30 6a10 10 0 0 0-9.4 13.4L7.5 32.5a3.9 3.9 0 0 0 5.5 5.5l13.1-13.1A10 10 0 0 0 40 14.8l-5.6 5.6-5.4-1.4-1.4-5.4L33.2 8A10 10 0 0 0 30 6z"/>`,
  chart: `<path d="M7 7v34h34"/><rect class="f" x="13" y="26" width="5" height="10" rx="1"/><rect class="f" x="22" y="17" width="5" height="19" rx="1"/>
    <rect class="f" x="31" y="22" width="5" height="14" rx="1"/><path d="M13 19l9-8 9 5 8-7"/>`,
  book: `<path class="f" d="M24 12c-4-3-10-4-17-3v28c7-1 13 0 17 3 4-3 10-4 17-3V9c-7-1-13 0-17 3z"/><path d="M24 12v28M12 17h6M12 23h6M30 17h6M30 23h6"/>`,
  music: `<path d="M18 35V11l22-4v24M18 17l22-4"/><circle class="f" cx="13" cy="35" r="5"/><circle class="f" cx="35" cy="31" r="5"/>`,
  camera: `<path class="f" d="M6 15h8l3-5h14l3 5h8v24H6z"/><circle cx="24" cy="27" r="7"/><path d="M36 20h.01"/>`,
  globe: `<circle class="f" cx="24" cy="24" r="18"/><ellipse cx="24" cy="24" rx="8" ry="18"/><path d="M6 24h36M9 15h30M9 33h30"/>`,
  map: `<path class="f" d="M6 11l11-4 14 4 11-4v30l-11 4-14-4-11 4z"/><path d="M17 7v30M31 11v30"/><path d="M21 22l3 3 3-3M24 25v-6"/>`,
  terminal: `<rect class="f" x="5" y="8" width="38" height="32" rx="4"/><path d="M12 18l6 6-6 6M22 31h12"/>`,
  star: `<path class="f" d="M24 5l5.6 11.6 12.7 1.8-9.2 8.9 2.2 12.6L24 34l-11.3 5.9 2.2-12.6-9.2-8.9 12.7-1.8z"/>`,
  snake: `<path class="f" d="M10 38c0-6 5-9 11-9h8c4 0 6-2 6-5s-2-5-6-5H17c-5 0-8-3-8-7s3-7 8-7h17"/><path d="M10 38c0-6 5-9 11-9h8c4 0 6-2 6-5s-2-5-6-5H17c-5 0-8-3-8-7s3-7 8-7h17"/><circle cx="38" cy="8" r="3.5"/><path d="M41.5 8h3"/><circle cx="30" cy="39" r="3"/>`,
  tower: `<path class="f" d="M13 42 16 20h16l3 22z"/><path class="f" d="M11 8h6v4h4V8h6v4h4V8h6v12H11z"/><path d="M21 42v-7a3 3 0 0 1 6 0v7M24 25v4M7 42h34"/>`,
  chess: `<path class="f" d="M15 42h18l-2-6H17z"/><path d="M15 42h18M17 36h14"/><path class="f" d="M18 36c0-6 3-9 3-13l-5 2-3-4 8-10c3-3 9-3 12 2 3 5 2 14 0 23"/><circle cx="25" cy="16" r="1.2"/>`,
  pot: `<path class="f" d="M9 22h30v12a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8z"/><path d="M6 22h36M4 26h5M39 26h5"/><path d="M20 22v-3a4 4 0 0 1 8 0v3"/><path d="M17 15c0-3 2-3 2-6M24 14c0-3 2-3 2-6M31 15c0-3 2-3 2-6"/>`,
  spark: `<path class="f" d="M21 5l3.6 11.4L36 20l-11.4 3.6L21 35l-3.6-11.4L6 20l11.4-3.6z"/><path d="M36 30l1.4 4.6L42 36l-4.6 1.4L36 42l-1.4-4.6L30 36l4.6-1.4z"/>`,
  speech: `<path class="f" d="M6 10a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H17l-7 6v-6a4 4 0 0 1-4-4z"/><path d="M14 13h12M14 19h8"/><path d="M38 18h2a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4v5l-6-5H26a4 4 0 0 1-4-4v-2"/>`,
  radar: `<circle class="f" cx="24" cy="24" r="18"/><circle cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="4"/><path d="M24 24 36 12"/><path d="M33 29h.01M15 18h.01"/>`,
  anchor: `<circle cx="24" cy="9" r="3.5"/><path d="M24 12.5V42M16 20h16"/><path d="M7 28c1 8 8 14 17 14s16-6 17-14M7 28l-2 3M7 28l3 2M41 28l2 3M41 28l-3 2"/>`,
  gear: `<path class="f" d="M19.7 10.1 20.8 5.3h6.4l1.1 4.8 2.5 1.1 4.2-2.7 4.5 4.5-2.7 4.2 1.1 2.5 4.8 1.1v6.4l-4.8 1.1-1.1 2.5 2.7 4.2-4.5 4.5-4.2-2.7-2.5 1.1-1.1 4.8h-6.4l-1.1-4.8-2.5-1.1-4.2 2.7-4.5-4.5 2.7-4.2-1.1-2.5-4.8-1.1v-6.4l4.8-1.1 1.1-2.5-2.7-4.2 4.5-4.5 4.2 2.7z"/><circle cx="24" cy="24" r="6"/>`,
  tv: `<path d="M17 5l7 7 7-7"/><rect class="f" x="5" y="12" width="38" height="26" rx="4"/><path d="M20.5 19.5v11l9-5.5z"/><path d="M16 43h16"/>`,
  // Bedienelemente (Fensterknöpfe, Leisten)
  back: `<path d="M29 10 15 24l14 14"/>`,
  info: `<circle cx="24" cy="24" r="18"/><path d="M24 22v11M24 15h.01"/>`,
  min: `<path d="M12 32h24"/>`,
  max: `<rect x="11" y="11" width="26" height="26" rx="3"/>`,
  restore: `<rect x="9" y="17" width="22" height="22" rx="3"/><path d="M17 17v-5a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3h-5"/>`,
  close: `<path d="M13 13l22 22M35 13 13 35"/>`,
  external: `<path d="M27 8h13v13M40 8 22 26"/><path d="M34 28v9a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3h9"/>`,
  expand: `<path d="M8 18V8h10M30 8h10v10M40 30v10H30M18 40H8V30"/>`,
  reload: `<path d="M39 22a15 15 0 1 0-3.4 12.2"/><path d="M40 8v14H26"/>`,
};

/** Liefert das SVG eines Symbols als String. Unbekannte Namen → 'app'. */
export function icon(name, color = '#4fd8ff') {
  const body = (ICONS[name] || ICONS.app).replaceAll('class="f"', `fill="${color}" fill-opacity=".16"`);
  return `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export const ICON_NAMES = Object.keys(ICONS);
