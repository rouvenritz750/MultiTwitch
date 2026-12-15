// Eigene, schlichte Schachfiguren als Inline-SVG (viewBox 45 × 45) und Avatare der Computergegner.

const SOCKEL = 'M11 38.5h23a1.5 1.5 0 0 0 1.5-1.5v-1a2.5 2.5 0 0 0-2.5-2.5H12a2.5 2.5 0 0 0-2.5 2.5v1a1.5 1.5 0 0 0 1.5 1.5z';

// Pro Figur: Flächen (gefüllt) und Linien (nur Kontur, als Detail)
const FORMEN = {
  1: { // Bauer
    flaechen: ['M17 33.5c0-5 1.8-8.6 3.6-10.8h3.8c1.8 2.2 3.6 5.8 3.6 10.8z',
      'M17.5 20h10a1.8 1.8 0 0 1 0 3.6h-10a1.8 1.8 0 0 1 0-3.6z', 'M22.5 8a5.2 5.2 0 1 1 0 10.4a5.2 5.2 0 1 1 0-10.4z', SOCKEL],
    linien: [],
  },
  2: { // Springer
    flaechen: ['M15 33.5c-.6-5.2 1.6-8.8 5.2-11.6-2.6.6-5.1 1.7-7.2 1.4-1.6-.2-2.6-1.6-2-3.1 1.5-3.6 4.6-6.6 7.6-8.6l.4-3.6 2.6 2.5h1.6l1.6-3 1.5 3.6c5.2 2 8.2 6.7 8.2 13.6 0 4.2-1 7-2 8.8z', SOCKEL],
    linien: ['M27.6 13.4c2 2.2 3.4 5.2 3.4 9.4', 'M12.6 20.6h.01'],
    auge: [17.4, 15.4],
  },
  3: { // Läufer
    flaechen: ['M18.2 26h8.6l1.7 7.5h-12z',
      'M22.5 9.6c-5 3.6-8 8-7 12.9.4 1.8 1.4 3 2 3.5h10c.6-.5 1.6-1.7 2-3.5 1-4.9-2-9.3-7-12.9z',
      'M22.5 5.4a2.4 2.4 0 1 1 0 4.8a2.4 2.4 0 1 1 0-4.8z', SOCKEL],
    linien: ['M25 14.6l-3.6 4.6', 'M17.6 26h9.8'],
  },
  4: { // Turm
    flaechen: ['M15 33.5l1.6-14h11.8l1.6 14z',
      'M13 10.5v7a1.5 1.5 0 0 0 1.5 1.5h16a1.5 1.5 0 0 0 1.5-1.5v-7h-4.2v3.2h-3.4v-3.2h-3.8v3.2h-3.4v-3.2z', SOCKEL],
    linien: ['M16.4 23.5h12.2', 'M15.9 28.5h13.2'],
  },
  5: { // Dame
    flaechen: ['M12.4 33.5L9.6 16.4l6.2 8.4.4-12.6 4.4 11.6 1.9-13.6 1.9 13.6 4.4-11.6.4 12.6 6.2-8.4-2.8 17.1z',
      'M9.6 13.6a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4z', 'M16.2 9.9a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4z',
      'M22.5 7.4a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4z', 'M28.8 9.9a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4z',
      'M35.4 13.6a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4z', SOCKEL],
    linien: ['M12.2 29.4h20.6'],
  },
  6: { // König
    flaechen: ['M13 33.5c-2.6-4-3.2-8.6-.6-11.2 2.6-2.6 6.6-2 10.1 1.6 3.5-3.6 7.5-4.2 10.1-1.6 2.6 2.6 2 7.2-.6 11.2z',
      'M22.5 24.2c-2-3-2.1-7 0-9.7 2.1 2.7 2 6.7 0 9.7z',
      'M21 4.5h3v3h3v3h-3v4h-3v-4h-3v-3h3z', SOCKEL],
    linien: ['M12.4 29.4h20.2'],
  },
};

const FARBE = {
  '1': { fuell: '#f3efe4', rand: '#151a2a', detail: '#151a2a', licht: '#ffffff' },
  '-1': { fuell: '#262d45', rand: '#06080f', detail: '#9fb0d0', licht: '#3a4466' },
};

const cache = new Map();
// figurSvg(typ 1–6, farbe 1|-1) – liefert SVG-Text
export function figurSvg(typ, farbe, klasse = 'fig') {
  const k = typ * farbe + klasse;
  if (cache.has(k)) return cache.get(k);
  const f = FORMEN[typ], c = FARBE[farbe];
  let s = `<svg class="${klasse}" viewBox="0 0 45 45" aria-hidden="true"><g fill="${c.fuell}" stroke="${c.rand}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">`;
  for (const d of f.flaechen) s += `<path d="${d}"/>`;
  s += `</g><g fill="none" stroke="${c.detail}" stroke-width="1.4" stroke-linecap="round">`;
  for (const d of f.linien) s += `<path d="${d}"/>`;
  s += '</g>';
  if (f.auge) s += `<circle cx="${f.auge[0]}" cy="${f.auge[1]}" r="1.25" fill="${c.detail}"/>`;
  s += '</svg>';
  cache.set(k, s);
  return s;
}

// ---------- Avatare (eigene Figuren) ----------
export const AVATARE = {
  // Kalle Kiesel – fröhlicher Anfänger mit Schirmmütze
  kalle: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" fill="#2e7d6b"/><circle cx="32" cy="70" r="26" fill="#f2b33d"/>
    <circle cx="32" cy="36" r="15" fill="#f4c9a0"/>
    <path d="M16 31c0-10 7-15 16-15s16 5 16 15z" fill="#e0524f"/><path d="M40 29h14c0 2.5-2 4-5 4H40z" fill="#b83d3b"/>
    <circle cx="27" cy="36" r="2" fill="#1c2340"/><circle cx="37" cy="36" r="2" fill="#1c2340"/>
    <path d="M26 43c3.5 3.5 8.5 3.5 12 0" fill="none" stroke="#1c2340" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="23" cy="41" r="1" fill="#d9926a"/><circle cx="41" cy="41" r="1" fill="#d9926a"/><circle cx="25" cy="43" r=".9" fill="#d9926a"/></svg>`,
  // Greta Gambit – angriffslustig, rote Zöpfe
  greta: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" fill="#5b3f8c"/><circle cx="32" cy="72" r="27" fill="#79bcd8"/>
    <circle cx="15" cy="42" r="6" fill="#c8562e"/><circle cx="49" cy="42" r="6" fill="#c8562e"/>
    <circle cx="32" cy="35" r="15" fill="#efc39b"/>
    <path d="M17 33c0-11 6-16 15-16s15 5 15 16c-5-2-9-6-11-10-3 5-10 9-19 10z" fill="#d8643a"/>
    <path d="M24 33.5l5 1.5M40 33.5l-5 1.5" stroke="#1c2340" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="27" cy="37.5" r="1.9" fill="#1c2340"/><circle cx="37" cy="37.5" r="1.9" fill="#1c2340"/>
    <path d="M27 43.5c3 1.5 7 1.5 10-1" fill="none" stroke="#1c2340" stroke-width="2" stroke-linecap="round"/></svg>`,
  // Professor Falk – ruhig, Brille, grauer Bart
  falk: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" fill="#1f3a5f"/><circle cx="32" cy="74" r="28" fill="#3b4a6b"/>
    <path d="M27 50l5 6 5-6z" fill="#e2e5ef"/>
    <circle cx="32" cy="34" r="15" fill="#e3b892"/>
    <path d="M17.5 31c0-9 6-14 14.5-14s14.5 5 14.5 14c-2-4-4-6-6-6.5-3 2-14 2-17 0-2 .5-4 2.5-6 6.5z" fill="#c9ccd6"/>
    <path d="M19 38c1 9 6 14 13 14s12-5 13-14c-3 3-6 4-13 4s-10-1-13-4z" fill="#c9ccd6"/>
    <circle cx="26.5" cy="34" r="4.2" fill="#ffffff22" stroke="#1c2340" stroke-width="1.8"/>
    <circle cx="37.5" cy="34" r="4.2" fill="#ffffff22" stroke="#1c2340" stroke-width="1.8"/>
    <path d="M30.7 34h2.6" stroke="#1c2340" stroke-width="1.8"/>
    <circle cx="26.5" cy="34.5" r="1.5" fill="#1c2340"/><circle cx="37.5" cy="34.5" r="1.5" fill="#1c2340"/>
    <path d="M28.5 44.5c2.3 1 4.7 1 7 0" fill="none" stroke="#7d6a5a" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  // Spieler
  du: `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#2a3352"/>
    <circle cx="32" cy="26" r="11" fill="#9aa1ae"/><path d="M12 60c2-13 10-19 20-19s18 6 20 19z" fill="#9aa1ae"/></svg>`,
};
