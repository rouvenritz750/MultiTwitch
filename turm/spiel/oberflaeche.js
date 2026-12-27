// Grenzwacht – Oberfläche: Anzeigen, Ausbaumenü, Wellenvorschau, Einführung, Einstellungen, Statistik, Sieg und Niederlage.
//
//   const O = erzeugeOberflaeche({ L, kern, ton });      // ton darf fehlen; lädt oberflaeche.css selbst
//
// Alle Zahlen kommen aus L (logik.js), hier stehen nur Texte und Gestaltung. Bilder am Boden und Kamera macht der KERN (kern.js).
// Aufbau unten: ein Platz für genau eine Mitteilung (Vorschau, Hinweis der Einführung oder Zielhilfe), darunter die Knopfleiste.
// Gemerkt wird unter „grenzwacht-oberflaeche“: Lautstärken, stumm, Tempo, Einführung. Grafikstufe und Bewegung merkt sich der KERN.
const SCHLUESSEL = 'grenzwacht-oberflaeche', METER = 2;        // 1 Einheit der Karte = 2 m
const ROEMISCH = ['', 'I', 'II', 'III'], ZAHLWORT = ['', 'Eine Welle', 'Zwei Wellen', 'Drei Wellen', 'Vier Wellen', 'Fünf Wellen'];
const ZIELE = [['erster', 'Erster'], ['staerkster', 'Stärkster'], ['schwaechster', 'Schwächster'], ['naechster', 'Nächster']];
const ZIELTEXT = { erster: 'Schießt auf den, der dem Tor am nächsten ist.', staerkster: 'Schießt auf den mit dem meisten Leben.', schwaechster: 'Schießt auf den mit dem wenigsten Leben.', naechster: 'Schießt auf den, der ihm selbst am nächsten ist.' };

/* ================= Zeichen: alle selbst gezeichnet, 24 × 24, Köpfe 32 × 32 ================= */
const l = (d, b = 2.4) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round"/>`, f = d => `<path d="${d}" fill-rule="evenodd"/>`;
const stern = (x, y, R, r, n = 5) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI * i / n - Math.PI / 2, q = i % 2 ? r : R; return (x + Math.cos(a) * q).toFixed(2) + ' ' + (y + Math.sin(a) * q).toFixed(2); }).join('L') + 'Z';
const TURM = 'M7 11h2.2v1.7h1.7V11h2.2v1.7h1.7V11H17v4.1l-1.4 1.2V22H8.4v-5.7L7 15.1Z', SCHILD = 'M12 2.2 20 5v7c0 5-3.3 8.200-8 9.800C7.300 20.200 4 17 4 12V5Z';
const AUGEN = 'M9.800 12.400l4.700 2.100-.7 2.300c-2.300.2-3.700-1.300-4-4.400ZM22.200 12.400l-4.700 2.100.7 2.300c2.300.2 3.700-1.300 4-4.400Z', HAUER = 'M11.200 23.300l.9-4 1.700 1.500h4.400l1.700-1.500.9 4-2.600-1h-4.400Z';
const GESICHT = 'M16 4c4.700 0 7.700 2.500 8.100 6.600L30 7.200c.2 4.500-2 7.700-5.900 8.900-.5 3.300-1.600 6.100-3 8.300-1.300 2.100-3 3.600-5.100 3.600s-3.800-1.500-5.100-3.600c-1.400-2.200-2.500-5-3-8.300C4 14.900 1.800 11.700 2 7.200l5.900 3.400C8.300 6.500 11.300 4 16 4Z';
const BREIT = 'M16 4.500c5.600 0 9 2.500 9.500 6.700l5-1.900c-.1 3.900-1.900 6.400-4.800 7.200.3 4.300-.6 7.300-2.600 9.300C21.200 27.600 18.800 28.500 16 28.500s-5.200-.9-7.100-2.700c-2-2-2.900-5-2.600-9.300-2.900-.8-4.700-3.300-4.800-7.200l5 1.900C7 7 10.400 4.500 16 4.500Z';
const BILD = {
  muenze: f('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM7.500 6.500h2V8H11V6.500h2V8h1.500V6.500h2v3.800l-1.200 1.200v6H8.700v-6L7.500 10.300Z'),
  tor: l('M3.600 21V11a8.400 8.400 0 0 1 16.800 0v10', 2.6) + l('M8.500 5v16M12 3.500V21M15.500 5v16M4 11.500h16M4 16.500h16', 1.5),
  wimpel: f('M4 2.500a1.100 1.100 0 0 1 2.200 0V3L21 7.800 6.200 13v8.500a1.100 1.100 0 0 1-2.200 0Z'),
  horn: l('M3 4.600 6 3.300c.8 5 3.700 7.900 8.300 8.600 2.100.3 3.800-.1 5.400-1.200L22 19.600c-2.700 1.500-5.800 1.800-9.200.9C6.800 19 3.300 13.400 3 4.600Z', 2.2) + l('M10.300 10.600 7 15.300M15.800 12.200 14.600 20.500', 2.2),
  hagel: l('M5 4v9M12 7v9M19 3v9', 2.2) + f('M5 19.500 2 13h6ZM12 22.500 9 16h6ZM19 18.500 16 12h6Z') + l('M3 2l2 2 2-2M10 5l2 2 2-2M17 1l2 2 2-2', 1.6),
  schaden: f('M22 2l-3.200 11.500-3-2.700L5.700 21 3 18.300 13.200 8.200l-2.700-3Z'),
  takt: f('M5 2h14v3.200l-4.800 6.800 4.800 6.800V22H5v-3.200L9.800 12 5 5.200ZM8 5l2.400 3.500h3.200L16 5Z'),
  reichweite: `<circle cx="12" cy="12" r="9.300" fill="none" stroke="currentColor" stroke-width="2.200" stroke-dasharray="4.200 2.500"/><circle cx="12" cy="12" r="2.600"/>` + l('M12 12h6.500', 2),
  krit: f(stern(12, 12, 11.2, 5, 8)), hoch: f('M12 2.500 21 12.500h-5.300V21H8.300v-8.500H3Z'), plus: f('M9.900 3h4.200v6.900H21v4.200h-6.900V21H9.900v-6.900H3V9.900h6.900Z'),
  pause: f('M5 3.500h5v17H5ZM14 3.500h5v17h-5Z'), spiel: f('M6 3l15 9-15 9Z'), karte: l('M3 6.200 9 3.800l6 2.400 6-2.400v14L15 20.200l-6-2.400-6 2.400ZM9 3.800v14M15 6.200v14', 2),
  menue: f('M3 4h18v3.800H3ZM3 10.100h18v3.800H3ZM3 16.200h18V20H3Z'), zu: l('M5.500 5.500l13 13M18.500 5.500l-13 13', 3), links: l('M15 4.500 7.500 12l7.500 7.500', 3), rechts: l('M9 4.500 16.500 12 9 19.500', 3), auf: l('M4.500 15 12 7.500l7.500 7.500', 3),
  ton: f('M3 8.500h4L12.500 4v16L7 15.500H3Z') + l('M16 8.500c1.800 2 1.800 5 0 7M19 5.500c3.400 3.700 3.400 9.300 0 13', 2.2), stumm: f('M3 8.500h4L12.500 4v16L7 15.500H3Z') + l('M16 9l5.500 6M21.500 9 16 15', 2.4),
  note: f('M9 3.500 20 2v13.700a3.700 3.200 0 1 1-2.400-3V7L11.400 8v10a3.700 3.200 0 1 1-2.400-3Z'), berge: f('M1.500 20 9 6.500l4 7 2.300-3.500L22.500 20Z'), ruhe: l('M2.500 9c3-3 6-3 9.500 0s6.500 3 9.500 0M2.500 16c3-3 6-3 9.500 0s6.500 3 9.500 0', 2.4),
  kreislauf: l('M19.500 12a7.500 7.500 0 1 1-2.300-5.400', 2.6) + f('M21 2v7.500h-7.500Z'), saeulen: f('M3 12h4.500v9H3ZM9.700 4h4.500v17H9.700ZM16.500 8.500H21V21h-4.500Z'), kopieren: f('M8 2h12.500v15H17V5.500H8Z') + f('M3.500 7H15v15H3.500ZM6.300 11v1.700h6V11ZM6.300 15v1.700h6V15Z'),
  hinaus: f('M4 2.500h10v4h-2.600V5H6.600v14h4.800v-1.500H14v4H4Z') + l('M10.500 12h10M17 8l4 4-4 4', 2.4), haken: l('M4 12.500l5.500 5.500L20 6.500', 3.2), achtung: f('M12 2 23 21.500H1ZM10.700 8.500l.4 6.500h1.800l.4-6.500ZM12 16.300a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800Z'),
  schloss: f('M5 10h14v11H5Z') + l('M8 10V7.500a4 4 0 0 1 8 0V10', 2.4), pfeil: l('M3 12h16M13.500 6.500 19 12l-5.500 5.500', 2.8), frage: l('M7.500 8.500a4.500 4.500 0 1 1 6.500 4c-1.500.8-2 1.600-2 3.200', 2.8) + `<circle cx="12" cy="20" r="1.800"/>`,
  zeit: `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.400"/>` + l('M12 6.500V12l4 2.500', 2.4), schaedel: f('M12 2.500c5 0 8.500 3.300 8.500 8 0 2.700-1.200 4.800-3 6.200V21h-11v-4.300c-1.800-1.400-3-3.500-3-6.200 0-4.700 3.500-8 8.500-8ZM8.300 9a2.200 2.200 0 1 0 0 4.400A2.200 2.200 0 0 0 8.300 9ZM15.700 9a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400ZM12 13.500l-1.300 2.800h2.600Z'),
  wappen: f(stern(12, 5.2, 4.4, 1.9)) + f(TURM),
  erster: l('M2.500 12h12M9.500 6.500 15 12l-5.500 5.500', 2.6) + f('M18.500 3H22v18h-3.500Z'), staerkster: f(SCHILD), schwaechster: l(SCHILD, 2) + l('M13.500 3 10 9.500l4 2.500-3.500 9', 2), naechster: `<circle cx="12" cy="12" r="2.200"/>` + l('M2 12h5M4.500 8.500 8 12l-3.500 3.500M22 12h-5M19.500 8.500 16 12l3.500 3.500', 2.2),
};
const KOPF = {
  spaeher: f(GESICHT + AUGEN + HAUER),
  laeufer: `<g transform="translate(9.500 5) scale(.72)">${f(GESICHT + AUGEN + HAUER)}</g>` + l('M1.500 10h7M1.500 16h5.500M1.500 22h7.500', 2.4),
  brocken: f(BREIT + AUGEN + 'M9.500 25l.8-5 2.200 1.700h7l2.200-1.700.8 5-3.500-1.300h-6Z'),
  elite: f(GESICHT + AUGEN + HAUER) + f('M7.200 9.200C5 7 3.800 4 4.600.6 6.600 3.400 9 4.300 12 4.200h8c3 .1 5.400-.8 7.400-3.600.8 3.400-.4 6.400-2.600 8.600L16 11.300Z'),
  anfuehrer: f(BREIT + AUGEN + 'M9.500 25l.8-5 2.200 1.700h7l2.200-1.700.8 5-3.500-1.300h-6Z') + f('M5.800 10 4.300 1.500l5 3.200L12.200.4 16 4.600 19.800.4l2.900 4.300 5-3.200L26.200 10 16 12Z'),
};
const bild = (n, k = '') => { const kopf = KOPF[n]; return `<svg class="gw-b ${k}" viewBox="${kopf ? '0 0 32 32' : '0 0 24 24'}" aria-hidden="true" focusable="false">${kopf || BILD[n] || ''}</svg>`; };

/* ================= Zahlen und Texte ================= */
const rund = n => Math.round(n).toLocaleString('de-DE'), komma = (n, s = 1) => n.toLocaleString('de-DE', { minimumFractionDigits: s, maximumFractionDigits: s }), glatt = n => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const knapp = n => n < 1e5 ? rund(n) : n < 1e6 ? Math.floor(n / 1e3) + ' Tsd.' : komma(Math.floor(n / 1e5) / 10) + ' Mio.', prozent = a => a <= 0 ? 0 : Math.max(1, Math.round(a * 100)), dauer = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const sicher = t => String(t).replace(/[&<>"]/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[z]);

export function erzeugeOberflaeche({ L, kern, ton = null }) {
  const Z = L.zustand, PLAETZE = Z.plaetze.map((_, i) => i);
  let merk = { musik: null, effekte: null, stumm: false, tempo: 1, fertig: [], ohneHinweise: false };
  try { const d = JSON.parse(localStorage.getItem(SCHLUESSEL)); if (d && typeof d === 'object') { for (const k of ['musik', 'effekte']) if (d[k] >= 0 && d[k] <= 1) merk[k] = d[k]; merk.stumm = d.stumm === true; if ([1, 2, 4].includes(d.tempo)) merk.tempo = d.tempo; if (Array.isArray(d.fertig)) merk.fertig = d.fertig.filter(x => typeof x === 'string'); merk.ohneHinweise = d.ohneHinweise === true; } } catch { /* ohne Speicher gelten die Vorgaben */ }
  const sichere = () => { try { localStorage.setItem(SCHLUESSEL, JSON.stringify(merk)); } catch { /* siehe oben */ } };
  if (ton) { const v = {}; for (const k of ['musik', 'effekte']) if (merk[k] != null) v[k] = merk[k]; if (Object.keys(v).length) ton.lautstaerke(v); if (merk.stumm) ton.stumm(true); }
  if (merk.tempo !== 1) kern.tempo(merk.tempo);
  const tippTon = () => ton?.spiele('tippen'), brumme = ms => { if (kern.zustand.bewegung !== false) try { navigator.vibrate?.(ms); } catch { /* nicht jedes Gerät */ } };

  /* ================= Gerüst ================= */
  const wurzel = document.createElement('div'); wurzel.className = 'gw'; wurzel.hidden = true;
  wurzel.innerHTML = `
    <div class="gw-marken" data-r="marken">${PLAETZE.map(i => `<button class="gw-marke" data-platz="${i}"><span></span></button>`).join('')}</div>
    <div class="gw-rand" data-r="rand"></div>
    <header class="gw-kopf">
      <div class="gw-tafel" data-r="tafel">
        <div class="gw-wert gw-w-welle"><small>Welle</small><b data-r="welle"></b></div>
        <div class="gw-wert gw-w-gold" data-r="goldfeld"><small>Gold</small><b>${bild('muenze')}<span data-r="gold"></span></b><i data-r="goldplus"></i></div>
        <div class="gw-wert gw-w-tor" data-r="torfeld"><small>Tor</small><b><span class="gw-heil">${bild('tor')}</span><span class="gw-not">${bild('achtung')}</span><span data-r="tor"></span></b><div class="gw-balken"><i data-r="torbalken"></i></div></div>
      </div>
      <div class="gw-ecke"><button class="gw-knopf gw-eckig" data-r="uebersicht" aria-label="Übersicht über den Pass" title="Übersicht (O)">${bild('karte')}</button><button class="gw-knopf gw-eckig" data-r="menueknopf" aria-label="Menü und Einstellungen" title="Menü (M)">${bild('menue')}</button></div>
    </header>
    <div class="gw-band" data-r="band"><b></b><span></span></div>
    <div class="gw-ruf" data-r="ruf"></div><div class="gw-nur-vorlesen" aria-live="polite" data-r="sprich"></div>
    <div class="gw-mitteilung" data-r="mitteilung"></div>
    <div class="gw-leiste" data-r="leiste">
      <button class="gw-knopf gw-hagel" data-r="hagel" title="Pfeilhagel (H)"><i class="gw-lade" data-r="hagellade"></i>${bild('hagel')}<span data-r="hageltext"></span></button>
      <button class="gw-knopf gw-haupt" data-r="haupt"><i class="gw-fort" data-r="hauptfort"></i><b data-r="haupttext"></b><small data-r="hauptklein"></small></button>
      <button class="gw-knopf gw-tempo" data-r="tempo" title="Tempo (T)"><span class="gw-winkel" aria-hidden="true"><i></i><i></i><i></i></span><b data-r="tempotext"></b></button>
      <button class="gw-knopf gw-pause" data-r="pause" title="Pause (Leertaste)"><span class="gw-an-pause">${bild('pause')}</span><span class="gw-an-spiel">${bild('spiel')}</span></button>
    </div>
    <section class="gw-bau" data-r="bau" aria-label="Ausbau" inert></section>`;
  document.body.append(wurzel); const r = {}; for (const e of wurzel.querySelectorAll('[data-r]')) r[e.dataset.r] = e; const marken = [...r.marken.children];
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./oberflaeche.css', import.meta.url).href; const zeigDich = () => { wurzel.hidden = false; freiraum(); takt(); }; css.onload = zeigDich; css.onerror = zeigDich; document.head.append(css);
  // Der Rücklink aus index.html wandert ins Menü, damit ihn während des Spiels niemand aus Versehen trifft
  const rueck = document.getElementById('zurueck'), rueckziel = rueck?.getAttribute('href') || '../index.html'; rueck?.remove();

  const text = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } }, html = (e, t) => { if (e._h !== t) { e._h = t; e.innerHTML = t; return true; } return false; }, klasse = (e, n, b) => { if (e.classList.contains(n) !== !!b) e.classList.toggle(n, !!b); }, stil = (e, n, w) => { if (e.style.getPropertyValue(n) !== w) e.style.setProperty(n, w); }, attr = (e, n, w) => { if (e.getAttribute(n) !== w) e.setAttribute(n, w); };
  const anstoss = (e, n = 'gw-stoss') => { e.classList.remove(n); void e.offsetWidth; e.classList.add(n); }, klick = (e, fn) => e.addEventListener('click', ev => { if (e.getAttribute('aria-disabled') !== 'true') tippTon(); fn(ev); });
  const quer = matchMedia('(min-aspect-ratio: 4/5)');

  // Welcher Rand des Bildes verdeckt ist: Der KERN rückt Tor und Weg in den freien Teil
  function freiraum() {
    if (wurzel.hidden) return; const H = innerHeight, kopf = r.tafel.getBoundingClientRect(), leiste = r.leiste.getBoundingClientRect(), offen = gewaehlt != null;
    kern.freiraum?.(quer.matches ? { oben: 14, unten: 16, links: offen ? Math.round(r.bau.offsetWidth + r.bau.offsetLeft) : 0, rechts: offen ? 0 : Math.round(Math.max(0, 800 - innerWidth) * 1.05) } : { oben: Math.round(kopf.bottom + 4), unten: Math.round(offen ? r.bau.offsetHeight + 6 : H - leiste.top + 72), links: 0, rechts: 0 });
    Object.assign(grenz, { l: kopf.left, r: innerWidth - kopf.left, o: kopf.bottom, u: leiste.top - (quer.matches ? 6 : 74), von: kopf.right + 36, bis: r.uebersicht.getBoundingClientRect().left - 36 }); stil(wurzel, '--bauhoehe', r.bau.offsetHeight + 'px');
  }

  /* ================= Kurze Meldungen ================= */
  let rufUhr = 0, bandUhr = 0;
  const sprich = t => { r.sprich.textContent = ''; setTimeout(() => { r.sprich.textContent = t; }, 40); };
  function rufe(t, b = '') { html(r.ruf, (b ? bild(b) : '') + `<span>${sicher(t)}</span>`); r.ruf._h = null; klasse(r.ruf, 'tief', r.band.classList.contains('an')); r.ruf.classList.add('an'); sprich(t); clearTimeout(rufUhr); rufUhr = setTimeout(() => r.ruf.classList.remove('an'), 2200); }
  function band(titel, unter = '', art = '', ms = 1900) { r.band.className = 'gw-band ' + art; text(r.band.children[0], titel); text(r.band.children[1], unter); void r.band.offsetWidth; r.band.classList.add('an'); r.ruf.classList.remove('an'); sprich(titel + '. ' + unter); clearTimeout(bandUhr); bandUhr = setTimeout(() => r.band.classList.remove('an'), ms); }

  /* ================= Kopfleiste ================= */
  let goldBild = Z.gold, goldUhr = 0;
  function kopfStand() {
    html(r.welle, Z.endlos ? rund(Z.welle) : `${Z.welle}<span> / ${Z.siegWelle}</span>`); const d = Z.gold - goldBild; if (d) goldBild = Math.abs(d) < 2 || wurzel.hidden ? Z.gold : goldBild + d * 0.45; text(r.gold, knapp(goldBild).replace(' Tsd.', 'k').replace(' Mio.', 'M'));
    const a = Z.torLeben / Z.torMax; text(r.tor, prozent(a) + ' %'); stil(r.torbalken, 'transform', `scaleX(${a.toFixed(3)})`); klasse(r.torfeld, 'knapp', a <= 0.35);
  }
  L.auf('gold', d => { if (d.plus > 0) { text(r.goldplus, '+' + rund(d.plus)); anstoss(r.goldplus, 'an'); clearTimeout(goldUhr); goldUhr = setTimeout(() => r.goldplus.classList.remove('an'), 1000); } anstoss(r.goldfeld); if (gewaehlt != null) bauStand(); });
  let torGewarnt = false;
  L.auf('tor', d => { if (!(d.schaden > 0)) return; anstoss(r.torfeld, 'gw-hieb'); anstoss(r.rand, 'an'); if (d.leben / d.max <= 0.35 && !torGewarnt && d.leben > 0) { torGewarnt = true; rufe('Das Tor hält nicht mehr lange', 'achtung'); } });

  /* ================= Knopfleiste ================= */
  let pauseVoll = 1, hagelBereit = null, endeBereit = false;
  function leisteStand() {
    const K = kern.zustand, w = Z.phase === 'welle', H = Z.hagel; let kopf, klein = '', art = '', anteil = 0;
    if (K.pause) [kopf, klein, art] = ['Weiterspielen', 'Angehalten', 'ruf'];
    else if (Z.phase === 'pause') {
      art = 'ruf'; if (Z.pauseRest == null) { pauseVoll = 1; kopf = `Welle ${rund(Z.welle)} starten`; const n = vorschau().anzahl; klein = n === 1 ? 'Ein Gegner' : n + ' Gegner'; }
      else { pauseVoll = Math.max(pauseVoll, Z.pauseRest); anteil = Z.pauseRest / pauseVoll; const s = Math.ceil(Z.pauseRest); kopf = Z.fruehBonus > 0 ? 'Früher rufen' : `Welle ${rund(Z.welle)} starten`; klein = (Z.fruehBonus > 0 ? `+${Z.fruehBonus} Gold, ` : '') + (Z.automatik ? `kommt in ${s} s` : `noch ${s} s`); }
    } else if (w) { const g = Z.gegner; kopf = g.uebrig === 1 ? 'Noch ein Gegner' : `Noch ${g.uebrig} Gegner`; klein = wellenTitel; anteil = g.gesamt ? 1 - g.uebrig / g.gesamt : 0; pauseVoll = 1; }
    else { kopf = Z.phase === 'sieg' ? 'Der Pass hält' : 'Das Tor ist gefallen'; if (endeBereit) { klein = 'Hier geht es weiter'; art = 'ruf'; } }
    text(r.haupttext, kopf); text(r.hauptklein, klein); klasse(r.haupt, 'gw-ruf-an', art); klasse(r.haupt, 'gw-still', !art); if (r.haupt.disabled !== !art) r.haupt.disabled = !art; stil(r.hauptfort, 'transform', `scaleX(${Math.max(0, Math.min(1, anteil)).toFixed(3)})`);
    const da = w && H.rest <= 0; klasse(r.hagel, 'bereit', da && !K.hagelZielen); klasse(r.hagel, 'zielt', K.hagelZielen); klasse(r.hagel, 'laedt', H.rest > 0); attr(r.hagel, 'aria-disabled', String(!da && !K.hagelZielen)); stil(r.hagellade, '--rest', (H.rest / H.dauer).toFixed(3));
    text(r.hageltext, K.hagelZielen ? 'Abbruch' : H.rest > 0 ? Math.ceil(H.rest) + ' s' : 'Hagel'); attr(r.hagel, 'aria-label', K.hagelZielen ? 'Pfeilhagel abbrechen' : H.rest > 0 ? `Pfeilhagel, bereit in ${Math.ceil(H.rest)} Sekunden` : 'Pfeilhagel');
    if (hagelBereit === false && da) anstoss(r.hagel); hagelBereit = da;
    attr(r.tempo, 'data-n', String(K.tempo)); text(r.tempotext, K.tempo + '×'); attr(r.tempo, 'aria-label', `Tempo ${K.tempo}-fach, antippen zum Ändern`); klasse(r.pause, 'an', K.pause); attr(r.pause, 'aria-label', K.pause ? 'Weiterspielen' : 'Pause');
  }
  const tempoWeiter = () => { merk.tempo = kern.tempo({ 1: 2, 2: 4, 4: 1 }[kern.zustand.tempo] || 1); sichere(); takt(); };
  function hauptTat() { if (kern.zustand.pause) kern.pause(false); else if (Z.phase === 'pause') { schliesseBau(); L.starteWelle(); } else if (endeBereit && !fenster.size) (Z.phase === 'sieg' ? siegFenster : niederlageFenster)(); takt(); }
  function hagelTat() {
    if (kern.zustand.hagelZielen) kern.hagelZielen(false); else if (Z.phase !== 'welle') rufe('Den Pfeilhagel gibt es erst in der Welle', 'hagel'); else if (Z.hagel.rest > 0) rufe(`Der Pfeilhagel braucht noch ${Math.ceil(Z.hagel.rest)} s`, 'hagel'); else if (!Z.gegner.lebend) rufe('Noch ist kein Gegner da', 'hagel');
    else { schliesseBau(); if (kern.zustand.pause) kern.pause(false); kern.hagelZielen(true); } takt();
  }
  klick(r.haupt, hauptTat); klick(r.hagel, hagelTat); klick(r.tempo, tempoWeiter); klick(r.pause, () => { kern.pause(!kern.zustand.pause); takt(); }); klick(r.menueknopf, () => menue());
  const blick = () => kern.pruef?.K?.name, uebersicht = () => { schliesseBau(); if (blick() === 'alles') kern.grundansicht(); else kern.uebersicht(); }; klick(r.uebersicht, uebersicht);

  /* ================= Eine Mitteilung über der Leiste: Zielhilfe, Einführung, Pause, Wellenvorschau ================= */
  let wellenTitel = '', vorschauSchluessel = '', vorschauWert = null;
  const vorschau = () => { const k = Z.phase + Z.welle; if (k !== vorschauSchluessel) { vorschauSchluessel = k; vorschauWert = L.vorschau(); } return vorschauWert; };
  function mitteilung() {
    const K = kern.zustand, h = hinweis; let inhalt = '', art = '';
    if (K.hagelZielen) { art = 'gw-hinweis'; inhalt = `${bild('hagel')}<p>Tippe auf die Gegner. Der Kreis zeigt, wo die Pfeile fallen.</p>`; }
    else if (h) { art = 'gw-hinweis'; inhalt = `${bild(h.bild || 'wappen')}<p>${h.text}</p><button class="gw-flach" data-tat="ohne">Hinweise aus</button>`; }
    else if (gewaehlt != null) art = 'leer';
    else if (K.pause) { art = 'gw-hinweis'; inhalt = `${bild('pause')}<p>Angehalten. Ausbauen geht trotzdem.</p>`; }
    else if (Z.phase === 'pause') {
      const v = vorschau(); art = 'gw-vorschau'; inhalt = `<button class="gw-kommt" data-tat="vorschau" aria-label="Welle ${v.welle}, ${sicher(v.titel)}: ${v.arten.map(a => a.anzahl + ' ' + sicher(a.name)).join(', ')}. Einzelheiten"><span class="gw-kommt-kopf"><small>Es kommen</small><b>${sicher(v.titel)}</b></span><span class="gw-koepfe">${v.arten.map(a => `<span class="gw-art${a.neu && v.welle > 1 ? ' neu' : ''}">${bild(a.art)}<b>${a.anzahl}</b></span>`).join('')}</span></button>
        <button class="gw-auto" data-tat="automatik" role="switch" aria-checked="${Z.automatik}" aria-label="Nächste Welle automatisch"><span class="gw-schieber"></span><small>Auto</small></button>`;
    } else art = 'leer';
    if (html(r.mitteilung, inhalt)) r.mitteilung.className = 'gw-mitteilung ' + art; else if (!r.mitteilung.classList.contains(art)) r.mitteilung.className = 'gw-mitteilung ' + art;
  }
  function automatik(b) { L.automatik(b); rufe(b ? 'Die nächste Welle kommt von allein' : 'Du startest jede Welle selbst', 'kreislauf'); takt(); }
  r.mitteilung.addEventListener('click', e => { const t = e.target.closest('[data-tat]')?.dataset.tat; if (!t) { if (hinweis) { tippTon(); erledigt(hinweis.name); takt(); } return; } tippTon(); if (t === 'ohne') { merk.ohneHinweise = true; sichere(); rufe('Hinweise aus. Im Menü kannst du sie wieder einschalten.'); } else if (t === 'vorschau') vorschauDialog(); else automatik(!Z.automatik); takt(); });

  /* ================= Marken über den Plätzen ================= */
  // Liegt ein Platz außerhalb des Bildes, wandert seine Marke an den Rand, zeigt mit einem Winkel dorthin und lässt sich antippen
  function markenStand() {
    const ruhig = kern.zustand.hagelZielen || Z.phase === 'sieg' || Z.phase === 'niederlage'; klasse(r.marken, 'kampf', Z.phase === 'welle');
    for (const i of PLAETZE) {
      const m = marken[i], frei = !Z.plaetze[i], geht = L.bezahlbar(i), zeigen = !ruhig && gewaehlt !== i && (geht || (frei && Z.phase === 'pause')); klasse(m, 'an', zeigen); if (!zeigen) continue; klasse(m, 'geht', geht); klasse(m, 'gw-zeig', hinweis?.platz?.(i)); const preis = rund(L.preis(i));
      html(m.firstChild, (geht ? bild(frei ? 'plus' : 'hoch') + (frei ? `<b>${preis}</b>` : '') : bild('muenze') + `<b>${preis}</b>`) + bild('rechts', 'gw-dorthin')); attr(m, 'aria-label', `${L.platzInfo(i).name}: ${frei ? 'Schützen anwerben' : 'verbessern'} für ${preis} Gold${geht ? '' : ', noch zu teuer'}`);
    }
  }
  const ort = [], grenz = { l: 8, r: 300, o: 60, u: 300, von: 0, bis: 0 };        // von–bis: Lücke zwischen den Tafeln, dort ist oben frei
  function markenOrt() {
    const g = grenz, da = [], rand = [];
    for (const i of PLAETZE) {
      if (!marken[i].classList.contains('an')) continue; const p = kern.bildschirmpunkt(i), oben = p.x > g.von && p.x < g.bis ? 0 : g.o;
      if (p.x > g.l + 12 && p.x < g.r - 12 && p.y > oben + 47 && p.y < g.u + 40) da.push([i, p.x, p.y, p, true]); else rand.push([i, Math.max(g.l + 42, Math.min(g.r - 42, p.x)), Math.max(oben + 48, Math.min(g.u, p.y)), p, false]);
    }
    for (const m of rand) { const nah = da.find(o => Math.abs(o[1] - m[1]) < 80 && Math.abs(o[2] - m[2]) < 38); if (nah) m[1] = nah[1] + (m[3].x < nah[1] || nah[1] + 124 > g.r ? -82 : 82); da.push(m); }      // nicht auf eine andere Marke setzen
    for (const [i, px, py, p, drin] of da) {
      const m = marken[i], x = Math.round(px * 2) / 2, y = Math.round(py * 2) / 2, k = `${x} ${y} ${drin} ${gewaehlt == null}`; if (ort[i] === k) continue; ort[i] = k;
      m.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`; klasse(m, 'fern', !drin); klasse(m, 'weg', !drin && gewaehlt != null); if (!drin) m.style.setProperty('--w', Math.atan2(p.y - y, p.x - x).toFixed(2) + 'rad');
    }
  }
  r.marken.addEventListener('click', e => { const b = e.target.closest('[data-platz]'); if (b) oeffneBau(+b.dataset.platz); });

  /* ================= Ausbaumenü ================= */
  let gewaehlt = null;
  function oeffneBau(i) {
    if (Z.phase === 'sieg' || Z.phase === 'niederlage') return; gewaehlt = i; tippTon(); bauStand(); r.bau.classList.add('an'); r.bau.inert = false; wurzel.classList.add('gw-offen'); document.documentElement.classList.add('gw-bau-offen');
    r.bau.scrollTop = 0; freiraum(); kern.waehle(i); takt();
  }
  function schliesseBau() {
    if (gewaehlt == null) return; gewaehlt = null; if (r.bau.contains(document.activeElement)) document.activeElement.blur(); r.bau.classList.remove('an'); r.bau.inert = true; wurzel.classList.remove('gw-offen'); document.documentElement.classList.remove('gw-bau-offen'); kern.waehle(null); freiraum();
    takt();
  }
  const wertfeld = (b, name, jetzt, dann) => `<div class="gw-feld">${bild(b)}<div><small>${name}</small><span><b>${jetzt}</b>${dann != null && dann !== jetzt ? `${bild('pfeil', 'gw-dann')}<b class="gw-neu">${dann}</b>` : ''}</span></div></div>`;
  function bauStand() {
    const i = gewaehlt; if (i == null) return; const s = L.schuetze(i), n = L.naechster(i), o = L.platzInfo(i), preis = L.preis(i), geht = L.bezahlbar(i), a = s || n, d = s ? n : null, fehlt = preis == null ? 0 : preis - Z.gold, wechsel = s && n && n.stufe > s.stufe;
    const grad = s?.grad || 0, spur = [0, 1, 2].map(g => `<span class="${grad > g * 3 ? 'da' : ''}"><em>${ROEMISCH[g + 1]}</em>${[1, 2, 3].map(k => `<i class="${grad >= g * 3 + k ? 'an' : grad + 1 === g * 3 + k ? 'als' : ''}"></i>`).join('')}</span>`).join('');
    const teile = {
      kopf: `<button class="gw-flach gw-eckig" data-tat="vor" aria-label="Voriger Platz">${bild('links')}</button><div><h2>${sicher(o.name)}</h2><p>${s ? `${sicher(s.titel)}, Grad ${s.grad} von 9` : 'Noch unbesetzt'}</p></div><button class="gw-flach gw-eckig" data-tat="nach" aria-label="Nächster Platz">${bild('rechts')}</button><button class="gw-flach gw-eckig" data-tat="zu" aria-label="Schließen">${bild('zu')}</button>`,
      spur: s ? `<div class="gw-spur" role="img" aria-label="Grad ${s.grad} von 9, Stufe ${ROEMISCH[s.stufe]}">${spur}</div>` : `<p class="gw-ort">${sicher(o.hinweis)}</p>`,
      werte: wertfeld('schaden', 'Schaden je Pfeil', rund(a.schaden), d && rund(d.schaden)) + wertfeld('takt', 'Ein Schuss alle', komma(a.takt, 1) + ' s', d && komma(d.takt, 1) + ' s') + wertfeld('reichweite', 'Reichweite', glatt(a.reichweite * METER) + ' m', d && glatt(d.reichweite * METER) + ' m') + wertfeld('krit', 'Volltreffer', Math.round(a.krit * 100) + ' %', d && Math.round(d.krit * 100) + ' %'),
      ziel: s ? `<div class="gw-ziele" role="radiogroup" aria-label="Worauf zielt er?">${ZIELE.map(([k, t]) => `<button role="radio" aria-checked="${s.zielwahl === k}" data-ziel="${k}">${bild(k)}<span>${t}</span></button>`).join('')}</div>` : '',
      kauf: preis == null ? `<div class="gw-voll">${bild('wappen')}<b>Voll ausgebaut</b></div>` : `<button class="gw-knopf gw-kauf ${geht ? 'gw-ruf-an' : 'gw-arm'}" data-tat="kauf" aria-disabled="${!geht}"><span><b>${s ? 'Verbessern' : 'Schützen anwerben'}</b><small>${geht ? wechsel ? `wird ${sicher(n.titel)}, Stufe ${ROEMISCH[n.stufe]}` : s ? `auf Grad ${s.grad + 1}` : `${sicher(n.titel)}, Grad 1` : `Dir fehlen noch ${rund(fehlt)} Gold`}</small></span><span class="gw-preis">${bild(geht ? 'muenze' : 'schloss')}${rund(preis)}</span></button>`,
    };
    if (!r.bau.children.length) { r.bau.innerHTML = Object.keys(teile).map(k => `<div class="gw-bau-${k}"></div>`).join(''); }
    Object.values(teile).forEach((t, k) => html(r.bau.children[k], t));
  }
  function kaufe() { const i = gewaehlt; if (i == null) return; const s = Z.plaetze[i], preis = L.preis(i); if (s ? L.verbessere(i) : L.kaufe(i)) { brumme(14); anstoss(r.bau.children[2], 'gw-glanz'); anstoss(r.bau.children[1], 'gw-stoss'); } else { anstoss(r.bau.querySelector('.gw-kauf'), 'gw-nein'); if (preis != null) rufe(`Dir fehlen noch ${rund(preis - Z.gold)} Gold`, 'muenze'); } takt(); }
  r.bau.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || gewaehlt == null) return; if (b.dataset.ziel) { tippTon(); if (L.zielwahl(gewaehlt, b.dataset.ziel)) { bauStand(); r.bau.querySelector(`[data-ziel="${b.dataset.ziel}"]`)?.focus({ preventScroll: true }); rufe(ZIELTEXT[b.dataset.ziel], b.dataset.ziel); takt(); } return; }
    const t = b.dataset.tat; if (t === 'kauf') kaufe(); else if (t === 'zu') { tippTon(); schliesseBau(); } else if (t) oeffneBau((gewaehlt + (t === 'vor' ? PLAETZE.length - 1 : 1)) % PLAETZE.length);
  });
  kern.auf('platz', i => { if (!kern.zustand.hagelZielen) oeffneBau(i); }); kern.auf('boden', () => schliesseBau()); kern.auf('hagelZielen', () => takt()); kern.auf('pause', () => takt()); kern.auf('tempo', () => leisteStand());
  L.auf('stufe', d => { const s = L.schuetze(d.platz); if (d.wechsel && !d.neu) band(s.titel, `${L.platzInfo(d.platz).name}: Stufe ${ROEMISCH[d.stufe]} erreicht`, 'gut'); bauStand(); });

  /* ================= Einführung in den ersten drei Wellen: ein Hinweis zur Zeit ================= */
  // wann: darf jetzt erscheinen · platz/ziel: worauf gezeigt wird · zeit: verschwindet nach so vielen Sekunden · sonst endet er über erledigt(name)
  let hinweis = null, hinweisSeit = 0, zeigtAuf = null; const leer = () => PLAETZE.some(i => !Z.plaetze[i] && L.bezahlbar(i)), pausiert = () => Z.phase === 'pause';
  const HINWEISE = [
    { name: 'schuetze', wann: () => pausiert() && Z.welle === 1 && gewaehlt == null && PLAETZE.some(i => Z.plaetze[i] && L.bezahlbar(i)), platz: i => !!Z.plaetze[i], text: 'Dein Schütze bewacht das Tor. Tippe ihn an.' },
    { name: 'verbessern', wann: () => Z.welle === 1 && gewaehlt != null && Z.plaetze[gewaehlt] && L.bezahlbar(gewaehlt), ziel: () => r.bau.querySelector('.gw-kauf'), bild: 'hoch', text: 'Links steht der Wert jetzt, rechts danach. Verbessere ihn.' },
    { name: 'welle', wann: () => pausiert() && Z.welle === 1 && gewaehlt == null, ziel: () => r.haupt, bild: 'horn', text: 'Die Orks kommen über den Weg zum Tor. Starte die erste Welle.' },
    { name: 'schiessen', wann: () => Z.phase === 'welle' && Z.gegner.lebend > 0 && gewaehlt == null, ziel: () => r.goldfeld, bild: 'muenze', zeit: 8, text: 'Er zielt und schießt von allein. Jeder gefallene Ork bringt Gold.' },
    { name: 'zweiter', wann: () => pausiert() && Z.welle >= 2 && gewaehlt == null && leer(), platz: i => !Z.plaetze[i] && L.bezahlbar(i), bild: 'plus', zeit: 14, text: 'Das Gold reicht für einen zweiten Schützen: Tippe auf Plus.' },
    { name: 'frueh', wann: () => pausiert() && Z.welle >= 2 && gewaehlt == null && Z.fruehBonus > 0, ziel: () => r.haupt, bild: 'horn', zeit: 7, text: 'Alles gebaut? Wer die Welle früher ruft, bekommt Gold dazu.' },
    { name: 'hagel', wann: () => Z.phase === 'welle' && Z.welle >= 2 && Z.gegner.lebend >= 2 && Z.hagel.rest <= 0 && gewaehlt == null, ziel: () => r.hagel, bild: 'hagel', text: 'Pfeilhagel: hier tippen, dann auf die Gegner.' },
    { name: 'karte', wann: () => Z.phase === 'welle' && Z.welle >= 2 && merk.fertig.includes('hagel') && gewaehlt == null, ziel: () => r.uebersicht, bild: 'karte', zeit: 8, text: 'Ein Finger verschiebt das Bild, zwei Finger zoomen.' },
    { name: 'ziel', wann: () => Z.welle >= 2 && gewaehlt != null && !!Z.plaetze[gewaehlt] && !L.bezahlbar(gewaehlt), ziel: () => r.bau.querySelector('.gw-ziele'), bild: 'erster', zeit: 7, text: 'Hier legst du fest, auf wen er zuerst schießt.' },
  ];
  const einfuehrungLaeuft = () => !merk.ohneHinweise && !Z.endlos && Z.welle <= 3 && (pausiert() || Z.phase === 'welle');
  function erledigt(...namen) { for (const n of namen) if (!merk.fertig.includes(n)) merk.fertig.push(n); sichere(); if (hinweis && namen.includes(hinweis.name)) hinweis = null; }
  function einfuehrung() {
    const alt = hinweis, jetzt = performance.now(); if (hinweis?.zeit && !kern.zustand.pause && jetzt - hinweisSeit > hinweis.zeit * 1000) erledigt(hinweis.name);
    hinweis = !einfuehrungLaeuft() || kern.zustand.hagelZielen || document.querySelector('dialog[open]') ? null : HINWEISE.find(h => !merk.fertig.includes(h.name) && h.wann()) || null;
    if (hinweis !== alt) { hinweisSeit = jetzt; if (hinweis) sprich(hinweis.text); }
    const z = hinweis?.ziel?.() || null; if (z !== zeigtAuf) { zeigtAuf?.classList.remove('gw-zeig'); z?.classList.add('gw-zeig'); zeigtAuf = z; }
  }
  L.auf('stufe', d => { const erste = Z.welle === 1 && einfuehrungLaeuft() && !merk.fertig.includes('welle'); erledigt('schuetze', ...(d.neu ? ['zweiter'] : ['verbessern'])); if (erste) setTimeout(() => { if (Z.phase === 'pause' && gewaehlt != null && !L.bezahlbar(gewaehlt)) schliesseBau(); }, 1100); });
  L.auf('welleStart', d => erledigt('schuetze', 'welle', ...(d.welle > 1 ? ['frueh'] : []))); L.auf('hagel', () => erledigt('hagel'));

  /* ================= Fenster ================= */
  let selbstPause = false; const fenster = new Map();            // Fenster → seine Schließen-Funktion
  function dialog({ titel, inhalt, knoepfe = [], art = '', zwang = false, halt = true }) {
    if (halt && !fenster.size && !kern.zustand.pause) { selbstPause = true; kern.pause(true); }
    const d = document.createElement('dialog'), offenSeit = performance.now(); d.className = 'gw-dialog ' + art; d.setAttribute('aria-label', titel);
    d.innerHTML = `<div class="gw-holz"><div class="gw-blatt"><div class="gw-blatt-kopf"><h2>${titel}</h2>${zwang ? '' : `<button class="gw-flach gw-eckig" data-zu aria-label="Schließen">${bild('zu')}</button>`}</div><div class="gw-blatt-inhalt">${inhalt}</div>${knoepfe.length ? `<div class="gw-blatt-fuss">${knoepfe.map((k, i) => `<button class="gw-knopf ${k.haupt ? 'gw-ruf-an' : 'gw-hell'}" data-k="${i}">${k.bild ? bild(k.bild) : ''}<span><b>${k.text}</b>${k.klein ? `<small>${k.klein}</small>` : ''}</span></button>`).join('')}</div>` : ''}</div></div>`;
    const zu = () => { if (!fenster.delete(d)) return; d.close?.(); d.remove(); if (!fenster.size && selbstPause) { selbstPause = false; kern.pause(false); } takt(); };
    d.addEventListener('cancel', e => { e.preventDefault(); if (!zwang) zu(); }); d.addEventListener('close', () => zu());
    d.addEventListener('click', e => { if (e.target === d) { if (!zwang && e.timeStamp - offenSeit > 450) zu(); return; } const b = e.target.closest('button'); if (!b) return; if ('zu' in b.dataset) { tippTon(); zu(); } else if (b.dataset.k != null) { tippTon(); const k = knoepfe[+b.dataset.k]; if (k.bleibt) k.tat?.(b); else { zu(); k.tat?.(b); } } });
    wurzel.append(d); fenster.set(d, zu); if (d.showModal) d.showModal(); else { d.setAttribute('open', ''); d.classList.add('gw-ohne'); }      // ältere Browser ohne <dialog>
    d.tabIndex = -1; d.focus({ preventScroll: true }); takt(); return { d, zu };
  }
  const alleZu = () => { for (const zu of [...fenster.values()]) zu(); };

  function vorschauDialog() {
    const v = vorschau(); dialog({ titel: `Welle ${rund(v.welle)}: ${sicher(v.titel)}`, inhalt: `<ul class="gw-gegner">${v.arten.map(a => `<li>${bild(a.art)}<div><b>${a.anzahl} ${sicher(a.name)}${a.neu && v.welle > 1 ? '<em>Neu</em>' : ''}</b><p>${sicher(a.hinweis)}</p></div><span><small>Leben</small><b>${knapp(a.leben)}</b></span></li>`).join('')}</ul>`, knoepfe: [{ text: 'Verstanden', haupt: true }] });
  }
  const schalter = (name, b, text, an, klein = '') => `<button class="gw-zeile" role="switch" data-s="${name}" aria-checked="${an}">${bild(b)}<span>${text}${klein ? `<small>${klein}</small>` : ''}</span><i class="gw-schieber"></i></button>`;
  const regler = (name, b, text, wert) => `<label class="gw-zeile gw-reglerzeile">${bild(b)}<span>${text}</span><input type="range" min="0" max="100" step="5" value="${Math.round(wert * 100)}" data-l="${name}" style="--v:${Math.round(wert * 100)}%"><output>${Math.round(wert * 100)}</output></label>`;
  const GRAFIK = [['auto', 'Auto'], ['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch']], grafikWahl = () => kern.zustand.auto ? 'auto' : kern.zustand.qualitaet;
  function menue() {
    const laut = ton?.lautstaerke() || { musik: 0, effekte: 0 };
    const { d, zu } = dialog({ titel: 'Pause', art: 'gw-breit', inhalt: `<div class="gw-spalten"><div>
        ${schalter('automatik', 'kreislauf', 'Nächste Welle automatisch', Z.automatik)}
        ${ton ? schalter('ton', 'ton', 'Ton', !ton.stumm()) + regler('musik', 'note', 'Musik', laut.musik) + regler('effekte', 'horn', 'Effekte', laut.effekte) : ''}
      </div><div>
        <div class="gw-zeile gw-wahlzeile">${bild('berge')}<span>Grafik<small data-grafik></small></span><div class="gw-wahl" role="radiogroup" aria-label="Grafik">${GRAFIK.map(([k, t]) => `<button role="radio" data-g="${k}">${t}</button>`).join('')}</div></div>
        ${schalter('ruhig', 'ruhe', 'Weniger Bewegung', !kern.zustand.bewegung, 'Kein Wackeln, kein Pulsieren')}
        ${schalter('hinweise', 'frage', 'Hinweise für Neue', !merk.ohneHinweise, 'In den ersten drei Wellen')}
        <div class="gw-reihe"><button class="gw-knopf gw-hell" data-m="statistik">${bild('saeulen')}<span><b>Statistik</b></span></button><button class="gw-knopf gw-hell" data-m="neu">${bild('kreislauf')}<span><b>Neu beginnen</b></span></button></div>
        <a class="gw-knopf gw-hell gw-heim" href="${sicher(rueckziel)}">${bild('hinaus')}<span><b>Zur Kommandozentrale</b></span></a>
      </div></div><p class="gw-fussnote">${L.speicherOk ? 'Gespeichert wird von allein, immer vor der laufenden Welle.' : `${bild('achtung')} Hier lässt sich nichts speichern. Beim Schließen geht der Stand verloren.`}</p>`, knoepfe: [{ text: 'Weiterspielen', bild: 'spiel', haupt: true, tat: () => kern.pause(false) }] });
    const grafik = () => { for (const b of d.querySelectorAll('[data-g]')) attr(b, 'aria-checked', String(b.dataset.g === grafikWahl())); d.querySelector('[data-grafik]').textContent = kern.zustand.auto ? `Gerade ${GRAFIK.find(g => g[0] === kern.zustand.qualitaet)?.[1].toLowerCase()}` : 'Fest eingestellt'; }; grafik();
    d.addEventListener('input', e => { const n = e.target.dataset.l; if (!n) return; const w = +e.target.value; e.target.style.setProperty('--v', w + '%'); e.target.nextElementSibling.textContent = w; merk[n] = w / 100; ton.lautstaerke({ [n]: w / 100 }); sichere(); }); d.addEventListener('change', e => { if (e.target.dataset.l === 'effekte') ton.spiele('gold'); });
    d.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const { s, g, m } = b.dataset;
      if (g) { tippTon(); kern.qualitaet(g); grafik(); } else if (m === 'statistik') { tippTon(); statistik(); } else if (m === 'neu') { tippTon(); neuFragen(zu); }
      else if (s) { const an = b.getAttribute('aria-checked') !== 'true'; attr(b, 'aria-checked', String(an)); if (s === 'automatik') L.automatik(an); else if (s === 'ton') { merk.stumm = !an; ton.stumm(!an); } else if (s === 'ruhig') { kern.bewegung(!an); ruhig(); } else if (s === 'hinweise') { merk.ohneHinweise = !an; if (an) merk.fertig = []; } sichere(); tippTon(); }
    });
  }
  const ruhig = () => klasse(wurzel, 'gw-ruhig', kern.zustand.bewegung === false);
  function neuFragen(danach) { dialog({ titel: 'Neu beginnen?', art: 'gw-schmal', inhalt: '<p>Welle, Gold und alle Schützen gehen verloren. Das lässt sich nicht zurücknehmen.</p>', knoepfe: [{ text: 'Doch nicht', haupt: true }, { text: 'Neu beginnen', bild: 'kreislauf', tat: () => { danach?.(); alleZu(); L.neuesSpiel(); } }] }); }

  /* ================= Statistik ================= */
  async function kopiere(knopf) {
    const t = L.statistikText(); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { /* zweiter Weg */ }
    if (!ok) { const a = document.createElement('textarea'); a.value = t; a.readOnly = true; a.className = 'gw-kopierfeld'; const ort = knopf.closest('.gw-blatt').querySelector('.gw-blatt-inhalt'); ort.prepend(a); a.focus(); a.select(); a.setSelectionRange(0, t.length); try { ok = document.execCommand('copy'); } catch { ok = false; } if (ok) a.remove(); else ort.scrollTop = 0; }
    const b = knopf.querySelector('b'); b.textContent = ok ? 'Kopiert' : 'Text oben von Hand kopieren'; knopf.querySelector('svg').outerHTML = bild(ok ? 'haken' : 'achtung'); setTimeout(() => { if (knopf.isConnected) { b.textContent = 'Kopieren'; knopf.querySelector('svg').outerHTML = bild('kopieren'); } }, 2600);
  }
  const zahlen = liste => `<dl class="gw-zahlen">${liste.map(([b, n, w]) => `<div>${bild(b)}<dt>${n}</dt><dd>${w}</dd></div>`).join('')}</dl>`, gefallen = () => Object.values(Z.statistik.gefallen).reduce((a, b) => a + b, 0);
  function statistik() {
    const S = Z.statistik, H = S.hagel, quellen = [...PLAETZE.map(i => [L.platzInfo(i).name, S.schaden[i], S.gefallenDurch[i]]), ['Pfeilhagel', H.schaden, H.gefallen]], alles = quellen.reduce((a, q) => a + q[1], 0), hoechst = Math.max(1, ...quellen.map(q => q[1])), G = S.gold;
    dialog({ titel: 'Statistik', art: 'gw-breit', halt: Z.phase !== 'sieg' && Z.phase !== 'niederlage', inhalt: `${zahlen([['zeit', 'Spielzeit', dauer(S.zeit)], ['wimpel', 'Höchste Welle', rund(S.hoechsteWelle || Z.welle)], ['schaedel', 'Gefallene Orks', rund(gefallen())], ['muenze', 'Gold verdient', knapp(G.gegner + G.wellen + G.zins + G.frueh)]])}
      <h3>Schaden</h3><ul class="gw-anteile">${quellen.map(([n, w, g]) => `<li><span>${sicher(n)}</span><i><u style="width:${(w / hoechst * 100).toFixed(1)}%"></u></i><b>${alles ? Math.round(w / alles * 100) : 0} %</b><small>${rund(g)} gefallen</small></li>`).join('')}</ul>
      <h3>Wellen</h3>${S.wellen.length ? `<div class="gw-roll"><table><thead><tr><th>Welle</th><th>Zeit</th><th>Gold</th><th>Tor danach</th><th>Ergebnis</th></tr></thead><tbody>${[...S.wellen].reverse().map(w => `<tr><td>${rund(w.welle)}</td><td>${dauer(w.dauer)}</td><td>${knapp(w.gold)}</td><td>${w.torEnde == null ? '' : prozent(w.torEnde / Z.torMax) + ' %'}</td><td>${{ geschafft: 'geschafft', verloren: 'verloren', laeuft: 'läuft' }[w.ergebnis] || ''}</td></tr>`).join('')}</tbody></table></div>` : '<p>Noch keine Welle gespielt.</p>'}
      ${S.gruende.length ? `<h3>Niederlagen</h3><ul class="gw-gruende">${[...S.gruende].reverse().map(g => `<li>${sicher(g)}</li>`).join('')}</ul>` : ''}`, knoepfe: [{ text: 'Kopieren', bild: 'kopieren', haupt: true, bleibt: true, tat: kopiere }, { text: 'Schließen' }] });
  }

  /* ================= Sieg und Niederlage ================= */
  let endeUhr = 0; const nachher = (fn, ms) => { clearTimeout(endeUhr); endeUhr = setTimeout(() => { endeBereit = true; fn(); }, ms); };
  function siegFenster() {
    dialog({ titel: 'Der Pass ist gehalten', art: 'gw-ende gw-sieg', zwang: true, halt: false, inhalt: `<div class="gw-siegel">${bild('wappen')}</div><p>Alle ${Z.siegWelle} Wellen sind abgewehrt. Der Anführer ist gefallen, und dein Tor steht.</p>${zahlen([['zeit', 'Spielzeit', dauer(Z.statistik.zeit)], ['schaedel', 'Gefallene Orks', rund(gefallen())], ['tor', 'Tor', prozent(Z.torLeben / Z.torMax) + ' %']])}`,
      knoepfe: [{ text: 'Endlos weiterspielen', klein: 'Mit Gold und allen Schützen', bild: 'spiel', haupt: true, tat: () => { endeBereit = false; L.endlos(); takt(); } }, { text: 'Statistik', bild: 'saeulen', bleibt: true, tat: () => statistik() }, { text: 'Neu beginnen', bild: 'kreislauf', bleibt: true, tat: () => neuFragen() }] });
  }
  function niederlageFenster() {
    const e = Z.ende || {}, ziel = vorschau().welle, n = Z.welle - ziel; dialog({ titel: 'Das Tor ist gefallen', art: 'gw-ende gw-aus', zwang: true, halt: false, inhalt: `<p class="gw-gross">Welle ${rund(Z.welle)} hat den Pass überrannt.</p>${e.tipp ? `<div class="gw-tipp">${bild('wappen')}<p>${sicher(e.tipp)}</p></div>` : ''}${e.grund ? `<p class="gw-klein">${sicher(e.grund)}</p>` : ''}`,
      knoepfe: [{ text: n > 0 ? `${ZAHLWORT[n] || n + ' Wellen'} zurück` : `Welle ${rund(ziel)} noch einmal`, klein: `Ab Welle ${rund(ziel)}, Gold und Schützen bleiben`, bild: 'horn', haupt: true, tat: () => L.zurueckfallen() }, { text: 'Statistik', bild: 'saeulen', bleibt: true, tat: () => statistik() }, { text: 'Neu beginnen', bild: 'kreislauf', bleibt: true, tat: () => neuFragen() }] });
  }
  L.auf('sieg', () => { schliesseBau(); band('Sieg', 'Der Anführer ist gefallen', 'gut', 2400); nachher(siegFenster, 2300); });
  L.auf('niederlage', () => { schliesseBau(); alleZu(); band('Das Tor bricht', '', 'schlecht', 2300); nachher(niederlageFenster, 2700); });
  L.auf('welleStart', d => { wellenTitel = d.titel; const v = L.zustand; band(`Welle ${rund(d.welle)}`, d.titel, '', 1700); torGewarnt = v.torLeben / v.torMax <= 0.35; takt(); });
  L.auf('welleEnde', d => { if (Z.phase !== 'sieg') band(`Welle ${rund(d.welle)} geschafft`, `+${rund(d.lohn)} Gold${d.zins ? `, +${rund(d.zins)} Zins` : ''}${d.repariert > 0 ? ', Tor ausgebessert' : ''}`, 'gut', 2300); takt(); });
  L.auf('neu', d => { clearTimeout(endeUhr); endeBereit = false; alleZu(); schliesseBau(); vorschauSchluessel = ''; goldBild = Z.gold; torGewarnt = false; kern.pause(false); kern.grundansicht?.(); band(...{ rueckfall: [`Zurück zu Welle ${rund(Z.welle)}`, 'Gold und Schützen sind geblieben'], endlos: ['Der Kampf geht weiter', `Ab jetzt ohne Ende, weiter mit Welle ${rund(Z.welle)}`] }[d.grund] || ['Neue Wacht', 'Dein erster Schütze steht bereit']); takt(); });

  /* ================= Tastatur ================= */
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || fenster.size || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; const t = e.key.toLowerCase(), knopf = e.target.closest?.('button, a');
    if (t === ' ' && !knopf) { e.preventDefault(); r.pause.click(); } else if (t === 'enter' && !knopf) { if (gewaehlt != null) kaufe(); else if (!r.haupt.disabled) r.haupt.click(); } else if (t === 'h') r.hagel.click(); else if (t === 't') r.tempo.click(); else if (t === 'o') r.uebersicht.click(); else if (t === 'm') menue();
    else if (t === 'escape') { if (kern.zustand.hagelZielen) kern.hagelZielen(false); else if (gewaehlt != null) schliesseBau(); else menue(); } else if (/^[1-9]$/.test(t) && PLAETZE[t - 1] != null) oeffneBau(t - 1);
  });

  /* ================= Takt ================= */
  function takt() { if (wurzel.hidden) return; kopfStand(); einfuehrung(); leisteStand(); mitteilung(); markenStand(); markenOrt(); if (gewaehlt != null) bauStand(); }
  setInterval(() => { if (!document.hidden) takt(); }, 120); kern.auf('bild', markenOrt); ruhig();
  let mass = ''; const neuMessen = () => { const m = innerWidth + 'x' + innerHeight; if (m !== mass) { mass = m; freiraum(); takt(); } }; addEventListener('resize', neuMessen); new ResizeObserver(() => { if (gewaehlt != null) freiraum(); }).observe(r.bau);
  if (L.geladen === 'geladen') { if (Z.welle > 1) setTimeout(() => rufe(`Willkommen zurück. Weiter vor Welle ${rund(Z.welle)}.`, 'wappen'), 900); } else if (L.geladen === 'unlesbar') setTimeout(() => rufe('Der Spielstand war beschädigt. Die Wacht beginnt neu.', 'achtung'), 900);
  return { wurzel, takt, oeffneBau, schliesseBau, menue, statistik, freiraum, get gewaehlt() { return gewaehlt; }, get hinweis() { return hinweis?.name ?? null; } };
}
