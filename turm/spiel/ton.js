// Grenzwacht – Ton. Alle Geräusche und die Musik werden hier berechnet, es gibt keine Klangdateien.
//
//   const T = erzeugeTon();
//   T.entsperren()                          bei der ersten Berührung (mehrfach aufrufen schadet nicht)
//   T.spiele(name, { ort, staerke })        ort = { x, z } in Welteinheiten (auch ein Vector3), staerke 0…1,6, Vorgabe 1
//   T.lautstaerke({ musik, effekte })       je 0…1, einzeln setzbar; ohne Angabe nur lesen → { musik, effekte }
//   T.stumm(b)
// Zusätzlich:
//   T.stimmung('ruhig' | 'kampf' | 'aus')   nimmt auch L.zustand.phase ('pause' | 'welle' | 'sieg' | 'niederlage'),
//                                           darf in jedem Bild gerufen werden
//   T.hoerer(x, z)                          Bildmitte am Boden, falls die Kamera wandert (Vorgabe: Mitte der Karte)
//   T.zustand()                             Messwerte für Prüfungen
//
// Aufbau: Jeder Klang wird einmal in wenigen Fassungen als Zahlenfeld gerechnet (in kleinen Stücken während des Ladens)
// und beim Abspielen leicht verstimmt. Das kostet im Spiel fast nichts, auch bei Tempo 4×.
// Ohne WebAudio und in Node bleibt alles stumm und wirft keine Fehler.

const RATE = 32000, TAU = Math.PI * 2;
const klemme = (x, a, b) => x < a ? a : x > b ? b : x;
const zahlOder = (x, ersatz) => Number.isFinite(x) ? x : ersatz;

/* ======================== Werkzeug: Klänge rechnen ======================== */

function zufallAus(saat) {                                                    // mulberry32: gleiche Saat = gleicher Klang
  let a = saat >>> 0;
  const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  r.von = (a, b) => a + (b - a) * r();
  r.um = (x, anteil) => x * (1 + (r() * 2 - 1) * anteil);
  return r;
}
const feld = dauer => new Float32Array(Math.ceil(dauer * RATE));

/** Kurve aus Stützpunkten [p, wert, p, wert, …], weich verbunden. */
function kurve(...s) {
  return p => {
    if (p <= s[0]) return s[1];
    for (let i = 2; i < s.length; i += 2) if (p <= s[i]) { let k = (p - s[i - 2]) / (s[i] - s[i - 2] || 1); k = k * k * (3 - 2 * k); return s[i - 1] + (s[i + 1] - s[i - 1]) * k; }
    return s[s.length - 1];
  };
}

/** Angeschlagener Körper: Summe abklingender Eigentöne [Hz, Stärke, Abklingzeit s]. `weich` = Dauer des Anschlags in s. */
function toene(b, t0, liste, { amp = 1, weich = 0.0008, fall = 0, r = null } = {}) {
  for (const [f, a, tau] of liste) {
    if (f > RATE * 0.46) continue;
    const start = Math.round(t0 * RATE), n = Math.min(b.length - start, Math.ceil(tau * 7.5 * RATE)), ab = Math.exp(-1 / (tau * RATE)), an = 1 - Math.exp(-1 / (weich * RATE));
    let ph = r ? r() * 0.6 : 0, h = a * amp, s = 0; const df = TAU * f / RATE;
    for (let i = 0; i < n; i++) { s += (1 - s) * an; b[start + i] += Math.sin(ph) * h * s; h *= ab; ph += df * (1 + fall * Math.exp(-i / (0.012 * RATE))); }
  }
}

/** Gefiltertes Rauschen; `f`, `amp` dürfen Zahlen oder Kurven über 0…1 sein. art: 'band' | 'tief' | 'hoch' */
function rauschen(b, r, t0, dauer, { f = 1000, q = 1, amp = 1, art = 'band', koernig = 0 } = {}) {
  const start = Math.round(t0 * RATE), n = Math.min(b.length - start, Math.round(dauer * RATE)), fF = typeof f === 'function', aF = typeof amp === 'function';
  let g = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0, z1 = 0, z2 = 0, h = aF ? amp(0) : amp, dh = 0;
  for (let i = 0; i < n; i++) {
    if (!(i & 31)) {
      const p = i / n; if (fF || !i) { g = Math.tan(Math.PI * Math.min(fF ? f(p) : f, RATE * 0.45) / RATE); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
      if (aF) dh = (amp(Math.min(1, (i + 32) / n)) - h) / 32;
    }
    let x = r() * 2 - 1; if (koernig) x *= r() < koernig ? 0 : 1.6;
    const v3 = x - z2, v1 = a1 * z1 + a2 * v3, v2 = z2 + a2 * z1 + a3 * v3; z1 = 2 * v1 - z1; z2 = 2 * v2 - z2;
    b[start + i] += (art === 'band' ? v1 * k : art === 'tief' ? v2 : x - k * v1 - v2) * h; h += dh;
  }
}
const klang = (an, tau) => p => p < an ? p / an : Math.exp(-(p - an) / tau);        // schnell da, klingt ab (p 0…1)

/** Dumpfer Schlag: Ton, der in der Tiefe absackt. */
function wumm(b, t0, von, bis, tau, amp, sack = 0.03) {
  const start = Math.round(t0 * RATE), n = Math.min(b.length - start, Math.ceil(tau * 7 * RATE)); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / RATE; ph += TAU * (bis + (von - bis) * Math.exp(-t / sack)) / RATE; b[start + i] += Math.sin(ph) * amp * Math.exp(-t / tau) * Math.min(1, t / 0.0015); }
}

/** Gezupfte Saite (Verzögerungsleitung mit Dämpfung). */
function saite(b, r, t0, f, { amp = 1, hell = 0.5, halten = 0.996, dauer = 2, zupf = 0.18 } = {}) {
  const start = Math.round(t0 * RATE), n = Math.min(b.length - start, Math.round(dauer * RATE)), laenge = RATE / f - 0.5, L = Math.floor(laenge), c = (1 - (laenge - L)) / (1 + (laenge - L));
  const leitung = new Float32Array(L); let tief = 0;
  for (let i = 0; i < L; i++) { tief += ((r() * 2 - 1) - tief) * (0.12 + hell * 0.8); leitung[i] = tief; }
  const kamm = Math.max(1, Math.round(L * zupf)), roh = leitung.slice(); for (let i = 0; i < L; i++) leitung[i] = roh[i] - roh[(i + L - kamm) % L];   // Zupfstelle
  let j = 0, vor = 0, ax = 0, ay = 0; const w = 0.5 - hell * 0.18;
  for (let i = 0; i < n; i++) {
    const x = leitung[j], y = ((1 - w) * x + w * vor) * halten; vor = x;
    const v = c * y + ax - c * ay; ax = y; ay = v; leitung[j] = v; if (++j === L) j = 0;
    b[start + i] += x * amp * Math.min(1, i / 40);
  }
}

/**
 * Raue Stimme: Stimmlippen-Impulse mit Unruhe, dazu die tiefen „falschen“ Stimmlippen (Knurren), geformt vom Mundraum.
 * f0, laut: Kurven über 0…1. mund: Liste [p, F1, F2, F3], die Vokale im Verlauf. knurr, hauch 0…1.
 */
function stimme(b, r, t0, dauer, { f0, laut, mund, knurr = 0.5, hauch = 0.25, zerre = 2.5, amp = 1 }) {
  const start = Math.round(t0 * RATE), n = Math.min(b.length - start, Math.round(dauer * RATE));
  const F = [1, 2, 3].map(k => kurve(...mund.flatMap(m => [m[0], m[k]]))), guete = [5, 8, 9, 9], hoehe = [1, 0.95, 0.8, 0.5];
  const y1 = new Float64Array(4), y2 = new Float64Array(4), c1 = new Float64Array(4), c2 = new Float64Array(4), gg = new Float64Array(4);
  let ph = 0, ph2 = r(), dp = 0, l = 0, dl = 0, wackel = 1, stark = 1, tief = 0, luft = 0, flatter = 0;
  for (let i = 0; i < n; i++) {
    if (!(i & 31)) {
      const p = i / n; dp = f0(p) / RATE; dl = (laut(Math.min(1, (i + 32) / n)) - l) / 32; flatter += ((r() * 2 - 1) - flatter) * 0.08;
      for (let k = 0; k < 4; k++) { const f = k < 3 ? F[k](p) : F[2](p) * 1.38, R = Math.exp(-Math.PI * f / guete[k] / RATE); c1[k] = 2 * R * Math.cos(TAU * f / RATE); c2[k] = -R * R; gg[k] = (1 - R) * hoehe[k] * 2.2; }
    }
    l += dl; ph += dp * wackel * (1 + flatter * 0.5); ph2 += dp * 0.5 * (1 + flatter * 0.9);
    if (ph >= 1) { ph -= 1; wackel = 1 + (r() - 0.5) * (0.05 + knurr * 0.16); stark = 1 - r() * knurr * 0.55; }
    if (ph2 >= 1) ph2 -= 1;
    const auf = ph < 0.55 ? Math.sin(Math.PI * ph / 0.55) : 0, zu = ph >= 0.55 && ph < 0.63 ? -(1 - (ph - 0.55) / 0.08) * 1.7 : 0;    // Luftstrom, dann schlagartiges Schließen
    const grob = 1 - knurr * 0.8 * (ph2 < 0.5 ? 0.5 - 0.5 * Math.cos(TAU * ph2 * 2) : 0.1);
    luft += ((r() * 2 - 1) - luft) * 0.55;
    const x = ((auf * 0.7 + zu) * stark * grob + luft * hauch * (0.35 + auf)) * l;
    let y = 0; for (let k = 0; k < 4; k++) { const v = x + c1[k] * y1[k] + c2[k] * y2[k]; y2[k] = y1[k]; y1[k] = v; y += v * gg[k] * (k & 1 ? -1 : 1); }
    tief += (y - tief) * 0.75; b[start + i] += Math.tanh(tief * zerre) * amp;
  }
}

/** Nachhall und Echo vom Fels, fest in den Klang gerechnet (spart Rechenzeit im Spiel). */
function hall(b, anteil = 0.2, laenge = 0.7, echos = null) {
  const n = b.length, ein = b.slice(), aus = new Float32Array(n);
  for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const L = Math.round(ms * RATE / 1000), l = new Float32Array(L), g = Math.pow(0.001, ms / 1000 / laenge); let j = 0, d = 0;
    for (let i = 0; i < n; i++) { const y = l[j]; d += (y - d) * 0.42; l[j] = ein[i] + d * g; if (++j === L) j = 0; aus[i] += y * 0.25; }
  }
  for (const ms of [5, 1.7]) { const L = Math.round(ms * RATE / 1000), l = new Float32Array(L); let j = 0; for (let i = 0; i < n; i++) { const y = l[j], x = aus[i]; l[j] = x + y * 0.7; if (++j === L) j = 0; aus[i] = y - 0.7 * l[j ? j - 1 : L - 1]; } }
  for (let i = 0; i < n; i++) b[i] += aus[i] * anteil;
  if (echos) for (const [ms, a] of echos) { const L = Math.round(ms * RATE / 1000); let t = 0, t2 = 0; for (let i = L; i < n; i++) { t += (ein[i - L] + aus[i - L] * 0.5 - t) * 0.22; t2 += (t - t2) * 0.4; b[i] += t2 * a; } }
}
const pressen = (b, k) => { for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k); };
const dichter = (b, k) => { let m = 0; for (const x of b) m = Math.max(m, Math.abs(x)); pressen(b, k / (m || 1)); };          // Spitzen kappen, damit Leises trägt

/** Gleichanteil weg, Stille am Ende abschneiden, sauber ein- und ausblenden, auf festen Spitzenwert bringen. */
function fertig(b, spitze = 0.7, aus = 0.03) {
  let t = 0; const c = 1 - Math.exp(-TAU * 38 / RATE); for (let i = 0; i < b.length; i++) { t += (b[i] - t) * c; b[i] -= t; }
  let m = 0; for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > m) m = a; } if (!(m > 0)) return b;
  let ende = b.length; while (ende > 400 && Math.abs(b[ende - 1]) < m * 0.0018) ende--;
  const nA = Math.min(b.length, ende + Math.round(aus * RATE)), o = b.slice(0, nA), g = spitze / m, e = Math.round(0.0008 * RATE), a = Math.min(nA >> 1, Math.round(aus * RATE * 2));
  for (let i = 0; i < nA; i++) o[i] *= g * (i < e ? i / e : 1) * (i >= nA - a ? 0.5 - 0.5 * Math.cos(Math.PI * (nA - 1 - i) / a) : 1);
  return o;
}

/* Klangkörper als Eigentöne */
const EISEN = [[1, 1, 1], [1.483, 0.7, 0.8], [2.17, 0.85, 0.62], [2.93, 0.55, 0.5], [3.71, 0.5, 0.4], [4.86, 0.4, 0.3], [6.24, 0.3, 0.22]];
const eisen = (r, f, tau, amp = 1) => EISEN.map(([v, a, t]) => [r.um(f * v, 0.025), a * amp * r.von(0.6, 1), tau * t]);
const MUENZE = [[1, 1, 1], [1.61, 0.75, 0.8], [2.27, 0.8, 0.6], [2.98, 0.4, 0.45]];
const HOLZ = [[1, 1, 1], [1.72, 0.7, 0.7], [2.61, 0.55, 0.5], [3.9, 0.35, 0.35], [5.4, 0.2, 0.25]];
const holz = (r, f, tau, amp = 1) => HOLZ.map(([v, a, t]) => [r.um(f * v, 0.04), a * amp * r.von(0.7, 1), tau * t]);
function muenze(b, r, t, amp, f = r.von(2700, 3900)) {                          // eine Münze, mit ein, zwei Nachprellern
  let a = amp, d = r.von(0.045, 0.075); for (let k = 0; k < 3; k++) { toene(b, t, MUENZE.map(([v, h, z]) => [r.um(f * v, 0.012), h * a, z * (k ? 0.03 : 0.085)]), { weich: 0.0003 }); t += d; d *= 0.6; a *= r.von(0.25, 0.45); }
}
/** Rufhorn: Rohrblatt-Welle, deren Obertöne mit dem Druck aufgehen. noten: [Beginn, Dauer, Hz, Stärke] */
function hornton(b, r, noten, { stimmen = 2, rau = 0.12, an = 0.09, hell = 1 } = {}) {
  for (const [t0, dauer, f, st] of noten) for (let s = 0; s < stimmen; s++) {
    const start = Math.round((t0 + s * 0.013) * RATE), n = Math.min(b.length - start, Math.round((dauer + 0.18) * RATE)); if (n <= 0) continue;
    const ff = f * (1 + (s - (stimmen - 1) / 2) * 0.0045); let ph = r(), l1 = 0, l2 = 0, l3 = 0, zit = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE, h = Math.min(1, t / an) * (t > dauer ? Math.max(0, 1 - (t - dauer) / 0.18) : 1), druck = h * h * (3 - 2 * h) * (0.86 + 0.14 * Math.min(1, t / (dauer * 0.6)));
      if (!(i & 15)) zit += ((r() * 2 - 1) - zit) * 0.05;
      const schwung = 1 - 0.045 * Math.exp(-t / 0.05) + 0.0035 * Math.sin(TAU * 4.7 * t) * Math.min(1, t / 0.7) + zit * 0.006 * (1 + rau); ph += ff * schwung / RATE; if (ph >= 1) ph -= 1;
      const x = (2 * ph - 1) + (ph < 0.42 ? 0.35 : -0.25) + (r() * 2 - 1) * rau, c = klemme((ff * 1.6 + ff * 11 * druck * druck * hell) * TAU / RATE, 0.01, 0.75);
      l1 += (x - l1) * c; l2 += (l1 - l2) * c; l3 += (l2 - l3) * Math.min(0.9, c * 1.6); b[start + i] += l3 * druck * st / stimmen;
    }
  }
}
function trommel(b, r, t, amp, f = 82) { wumm(b, t, f * 1.9, f, 0.15, amp * 0.55, 0.022); toene(b, t, [[f * 1.59, 0.5, 0.11], [f * 2.14, 0.45, 0.09], [f * 2.92, 0.4, 0.07], [f * 4.2, 0.42, 0.055], [f * 6.1, 0.36, 0.04], [f * 8.3, 0.24, 0.03]], { amp }); rauschen(b, r, t, 0.09, { f: 1100, q: 0.6, amp: p => amp * 1.3 * klang(0.02, 0.16)(p) }); }

/* ======================== Die 15 Geräusche ======================== */
// pegel: Lautheit im Spiel · fassungen: gerechnete Varianten · hoechst: gleichzeitige Stimmen · abstand: kürzeste Folge in s,
// was dichter kommt, wird zusammengefasst · rang: höher verdrängt niedriger · streu: Verstimmung beim Abspielen
const KLAENGE = {
  sehne: { pegel: 0.41, fassungen: 5, hoechst: 4, abstand: 0.055, rang: 1, streu: 0.07, baue(r) {
    const b = feld(0.5), f = r.von(118, 150);
    rauschen(b, r, 0, 0.03, { f: kurve(0, r.von(3000, 3800), 1, 1300), q: 0.7, amp: p => 1.7 * klang(0.03, 0.17)(p) });                     // Sehne schlägt an
    toene(b, 0.001, [[f, 0.5, 0.045], [f * 2.01, 0.75, 0.045], [f * 3.03, 0.7, 0.04], [f * 4.07, 0.6, 0.034], [f * 5.12, 0.5, 0.028], [f * 6.2, 0.4, 0.024], [f * 7.3, 0.34, 0.02], [f * 9.6, 0.25, 0.015], [f * 12.1, 0.18, 0.011]], { fall: 0.16, r });
    toene(b, 0.002, holz(r, r.von(330, 420), 0.024, 0.6), { r });                                                                    // Wurfarme
    const schnurr = r.von(21, 28); for (let i = 0; i < b.length; i++) { const t = i / RATE; b[i] *= 1 + 0.35 * Math.sin(TAU * schnurr * t) * Math.exp(-t / 0.08); }
    rauschen(b, r, 0.012, r.von(0.2, 0.27), { f: kurve(0, r.von(2600, 3200), 1, r.von(800, 1000)), q: 1.3, amp: kurve(0, 0, 0.16, 0.75, 0.45, 0.3, 1, 0) });       // Pfeil fliegt ab
    pressen(b, 0.9); return b; } },
  einschlag: { pegel: 0.39, fassungen: 5, hoechst: 4, abstand: 0.05, rang: 1, streu: 0.1, baue(r) {
    const b = feld(0.5);
    wumm(b, 0, r.von(300, 360), r.von(105, 135), 0.026, 0.8, 0.01); toene(b, 0, holz(r, r.von(410, 520), 0.017, 0.8), { r });
    rauschen(b, r, 0, 0.018, { f: r.von(2700, 3500), q: 0.6, amp: p => 1.5 * klang(0.03, 0.2)(p) });
    rauschen(b, r, 0.002, 0.13, { f: kurve(0, r.von(1900, 2500), 1, 650), q: 0.7, amp: p => 1.6 * klang(0.02, 0.17)(p), koernig: 0.5 });   // Erde und Steinchen
    const s = feld(0.5), z = r.von(36, 46); toene(s, 0.004, [[r.von(290, 340), 0.4, 0.07], [r.von(640, 740), 0.42, 0.06], [r.von(1180, 1360), 0.28, 0.045]], { r });   // Schaft zittert nach
    for (let i = 0; i < b.length; i++) { const t = i / RATE; b[i] += s[i] * (0.55 + 0.45 * Math.cos(TAU * z * t * (1 - t * 0.4))); }
    pressen(b, 0.8); return b; } },
  krit: { pegel: 0.51, fassungen: 3, hoechst: 2, abstand: 0.12, rang: 3, streu: 0.05, baue(r) {
    const b = feld(0.9);
    wumm(b, 0, 320, 84, 0.06, 0.85, 0.016); rauschen(b, r, 0, 0.05, { f: kurve(0, 3600, 1, 900), q: 0.6, amp: p => 1.1 * klang(0.02, 0.22)(p) });
    toene(b, 0.001, eisen(r, r.von(980, 1180), 0.17, 0.5), { r, weich: 0.0004 }); toene(b, 0.004, holz(r, 330, 0.04, 0.7), { r });
    pressen(b, 1.5); hall(b, 0.22, 0.5); return b; } },
  ork_treffer: { pegel: 0.48, fassungen: 6, hoechst: 4, abstand: 0.07, rang: 2, streu: 0.08, baue(r) {
    const b = feld(0.55), g = r.von(82, 112), v = r.um(560, 0.14), d = r.von(0.17, 0.26);
    wumm(b, 0, 210, 96, 0.03, 0.8, 0.012); rauschen(b, r, 0, 0.055, { f: kurve(0, 2400, 1, 600), q: 0.7, amp: p => 0.95 * klang(0.03, 0.2)(p) });     // Pfeil in Leder und Fleisch
    stimme(b, r, 0.035, d, { f0: kurve(0, g * 1.1, 0.2, g * 1.32, 1, g * 0.72), laut: kurve(0, 0, 0.1, 1, 0.45, 0.7, 1, 0), knurr: 0.55, hauch: 0.45, zerre: 2.6, amp: 0.62,
      mund: [[0, v * 0.8, 1000, 2100], [0.3, v * 1.12, r.von(980, 1250), 2250], [1, v * 0.7, 820, 2050]] });
    hall(b, 0.1, 0.3); return b; } },
  ork_tod: { pegel: 0.52, fassungen: 5, hoechst: 3, abstand: 0.13, rang: 3, streu: 0.07, baue(r) {
    const b = feld(1.7), g = r.von(92, 124), d = r.von(0.62, 0.86), v = r.um(640, 0.1);
    stimme(b, r, 0, d, { f0: kurve(0, g * 1.05, 0.12, g * 1.42, 0.5, g, 1, g * 0.5), laut: kurve(0, 0, 0.06, 1, 0.4, 0.85, 0.75, 0.42, 1, 0), knurr: 0.72, hauch: 0.4, zerre: 2.8, amp: 0.8,
      mund: [[0, v * 0.75, 1050, 2150], [0.15, v * 1.15, 1220, 2300], [0.6, v * 0.8, 880, 2150], [1, v * 0.52, 700, 2050]] });
    const t = d * r.von(0.86, 1);                                                                                                  // Körper und Ausrüstung schlagen auf
    wumm(b, t, 150, 62, 0.07, 0.85, 0.02); rauschen(b, r, t, 0.2, { f: kurve(0, 1300, 1, 320), q: 0.7, amp: p => 0.65 * klang(0.02, 0.2)(p) });
    for (let k = 0; k < 4; k++) toene(b, t + r.von(0.01, 0.16), eisen(r, r.von(900, 1700), 0.035, r.von(0.04, 0.1)), { r });
    wumm(b, t + r.von(0.11, 0.16), 120, 70, 0.045, 0.32, 0.02); hall(b, 0.14, 0.45); return b; } },
  ork_bruellen: { pegel: 0.95, fassungen: 2, hoechst: 1, abstand: 0.8, rang: 5, streu: 0.04, duckt: 0.45, baue(r) {
    const b = feld(3.4), g = r.von(78, 88);
    stimme(b, r, 0, 2.05, { f0: kurve(0, g * 0.8, 0.14, g * 1.5, 0.35, g * 1.75, 0.7, g * 1.35, 1, g * 0.66), laut: kurve(0, 0, 0.1, 0.75, 0.25, 1, 0.68, 0.95, 0.88, 0.45, 1, 0), knurr: 0.9, hauch: 0.5, zerre: 3.6, amp: 0.8,
      mund: [[0, 330, 720, 1950], [0.2, 640, 1050, 2200], [0.45, 760, 1240, 2350], [0.75, 600, 960, 2150], [1, 380, 720, 2000]] });
    stimme(b, r, 0.02, 1.95, { f0: kurve(0, g * 0.42, 0.3, g * 0.86, 1, g * 0.36), laut: kurve(0, 0, 0.15, 1, 0.7, 0.9, 1, 0), knurr: 0.6, hauch: 0.2, zerre: 3, amp: 0.4, mund: [[0, 260, 620, 1700], [0.4, 480, 860, 1900], [1, 300, 640, 1700]] });
    hall(b, 0.24, 0.9, [[290, 0.34], [470, 0.2]]); return b; } },
  horn: { pegel: 0.8, fassungen: 1, hoechst: 1, abstand: 1.5, rang: 5, streu: 0, duckt: 0.4, baue(r) {
    const b = feld(4.2); hornton(b, r, [[0, 0.62, 146.83, 0.8], [0.68, 1.55, 220, 1]], { stimmen: 3 }); hornton(b, r, [[0.7, 1.5, 110, 0.5]], { stimmen: 1 });
    dichter(b, 1.3); hall(b, 0.3, 1.3, [[310, 0.3], [520, 0.18]]); return b; } },
  gold: { pegel: 0.28, fassungen: 5, hoechst: 2, abstand: 0.11, rang: 1, streu: 0.05, baue(r) {
    const b = feld(0.7), n = 3 + Math.floor(r() * 2); let t = 0; for (let k = 0; k < n; k++) { muenze(b, r, t, k ? r.von(0.4, 0.8) : 0.9); t += r.von(0.035, 0.085); }
    rauschen(b, r, 0, 0.05, { f: 5200, q: 1, amp: p => 0.12 * klang(0.1, 0.3)(p) }); return b; } },
  kaufen: { pegel: 0.52, fassungen: 2, hoechst: 2, abstand: 0.1, rang: 4, streu: 0.02, baue(r) {
    const b = feld(1.1); for (const t of [0, 0.05, 0.12]) muenze(b, r, t, 0.34);
    wumm(b, 0.2, 260, 118, 0.05, 0.8, 0.014); toene(b, 0.2, holz(r, 235, 0.06, 0.65), { r }); rauschen(b, r, 0.2, 0.03, { f: 2300, q: 0.7, amp: p => 0.6 * klang(0.03, 0.2)(p) });     // Stiefel auf Bohlen
    toene(b, 0.36, holz(r, 290, 0.05, 0.5), { r }); wumm(b, 0.36, 230, 125, 0.04, 0.5, 0.014);
    saite(b, r, 0.24, 293.66, { amp: 0.3, hell: 0.45, halten: 0.988, dauer: 0.8 }); saite(b, r, 0.38, 440, { amp: 0.32, hell: 0.45, halten: 0.988, dauer: 0.7 });
    dichter(b, 1.6); hall(b, 0.14, 0.4); return b; } },
  stufe: { pegel: 0.6, fassungen: 1, hoechst: 1, abstand: 0.2, rang: 4, streu: 0, baue(r) {
    const b = feld(2.2); for (const [t, a] of [[0, 0.7], [0.17, 0.95]]) { toene(b, t, eisen(r, 1174.7, 0.2, 0.3 * a), { r, weich: 0.0004 }); rauschen(b, r, t, 0.02, { f: 4200, q: 0.8, amp: p => 0.5 * a * klang(0.03, 0.2)(p) }); wumm(b, t, 320, 150, 0.03, 0.55 * a, 0.012); }
    [293.66, 440, 587.33, 739.99].forEach((f, i) => saite(b, r, 0.32 + i * 0.085, f, { amp: 0.42, hell: 0.6, halten: 0.9945, dauer: 1.5 }));
    hall(b, 0.24, 0.9); return b; } },
  tor: { pegel: 0.61, fassungen: 4, hoechst: 2, abstand: 0.12, rang: 4, streu: 0.06, baue(r) {
    const b = feld(1.2), f = r.von(92, 106);
    wumm(b, 0, 210, 72, 0.085, 0.8, 0.02); toene(b, 0, holz(r, f, 0.11, 0.6), { r }); toene(b, 0.002, holz(r, f * 3.3, 0.075, 1), { r }); toene(b, 0.003, holz(r, f * 6.1, 0.035, 0.7), { r });
    rauschen(b, r, 0, 0.09, { f: kurve(0, 2600, 1, 700), q: 0.6, amp: p => 2.4 * klang(0.015, 0.16)(p), koernig: 0.3 });                              // Splittern
    for (let k = 0; k < 6; k++) toene(b, 0.012 + k * r.von(0.022, 0.04), eisen(r, r.von(620, 1050), 0.05, 0.2 * Math.pow(0.75, k)), { r });          // Beschläge klirren
    pressen(b, 1.15); hall(b, 0.2, 0.55); return b; } },
  hagel: { pegel: 0.51, fassungen: 2, hoechst: 1, abstand: 0.6, rang: 4, streu: 0.03, baue(r) {
    const b = feld(3.1);
    for (let k = 0; k < 13; k++) { const t = r.von(0, 0.24), f = r.von(120, 175), a = r.von(0.12, 0.28); toene(b, t, [[f, 0.7, 0.04], [f * 2, 0.7, 0.035], [f * 3, 0.5, 0.025], [f * 5, 0.3, 0.015]], { amp: a, fall: 0.15, r }); rauschen(b, r, t, 0.02, { f: 2600, q: 0.8, amp: p => a * klang(0.04, 0.2)(p) }); }
    rauschen(b, r, 0.08, 2.1, { f: kurve(0, 900, 0.45, 2500, 0.62, 2900, 1, 900), q: 1.1, amp: kurve(0, 0, 0.12, 0.16, 0.55, 0.5, 0.72, 0.34, 1, 0) });     // die Wolke kommt herunter
    rauschen(b, r, 0.5, 1.7, { f: kurve(0, 3400, 1, 1500), q: 4, amp: kurve(0, 0, 0.4, 0.22, 0.7, 0.16, 1, 0) });
    for (let k = 0; k < 26; k++) { const t = 1.15 + 1.35 * Math.pow(r(), 1.1), a = r.von(0.12, 0.34); wumm(b, t, 240, r.von(90, 130), 0.03, a, 0.012); rauschen(b, r, t, 0.08, { f: kurve(0, r.von(1400, 2300), 1, 500), q: 0.8, amp: p => a * klang(0.02, 0.17)(p) }); }
    dichter(b, 1.6); hall(b, 0.12, 0.5); return b; } },
  sieg: { pegel: 0.86, fassungen: 1, hoechst: 1, abstand: 2, rang: 6, streu: 0, duckt: 0.12, baue(r) {
    const b = feld(6.4), D = 146.83, takt = 0.3;
    hornton(b, r, [[0, takt * 0.8, D, 0.75], [takt, takt * 1.7, D * 1.5, 0.85], [takt * 3, takt * 0.8, D * 4 / 3, 0.8], [takt * 4, takt * 1.7, D * 1.6818, 0.9], [takt * 6, takt * 0.8, D * 1.5, 0.85], [takt * 7, 2.5, D * 2, 1]], { stimmen: 3, an: 0.05, rau: 0.08 });
    hornton(b, r, [[takt * 4, takt * 1.7, D * 4 / 3, 0.5], [takt * 7, 2.5, D * 1.26, 0.55], [takt * 7, 2.5, D * 1.5, 0.55], [takt * 7, 2.5, D * 0.5, 0.6]], { stimmen: 2, an: 0.06, rau: 0.06 });
    for (const [k, a] of [[0, 0.7], [1, 0.8], [3, 0.6], [4, 0.8], [6, 0.7], [7, 1], [7.5, 0.4], [8, 0.5], [9, 0.85], [11, 0.7]]) trommel(b, r, k * takt, a * 0.62, 78);
    for (let i = 0; i < 8; i++) saite(b, r, takt * 7 + i * 0.07, D * 2 * [1, 1.26, 1.5, 2, 2.52, 3, 4, 5.04][i], { amp: 0.16, hell: 0.6, halten: 0.996, dauer: 2.4 });
    dichter(b, 1.8); hall(b, 0.28, 1.2, [[330, 0.14]]); return b; } },
  niederlage: { pegel: 0.64, fassungen: 1, hoechst: 1, abstand: 2, rang: 6, streu: 0, duckt: 0.12, baue(r) {
    const b = feld(6.2), D = 146.83;
    wumm(b, 0, 190, 58, 0.22, 0.6, 0.04); rauschen(b, r, 0, 1.3, { f: kurve(0, 2100, 1, 380), q: 0.6, amp: p => 1.3 * klang(0.01, 0.2)(p), koernig: 0.6 });           // das Tor fällt
    for (let k = 0; k < 9; k++) toene(b, 0.05 + r() * 0.75, holz(r, r.von(190, 460), 0.05, r.von(0.2, 0.45)), { r });
    hornton(b, r, [[0.7, 0.85, D * 1.1892, 0.8], [1.6, 0.85, D * 1.1225, 0.75], [2.5, 2.1, D * 0.75, 0.9]], { stimmen: 2, an: 0.14, hell: 1.1 });
    hornton(b, r, [[0.7, 1.75, D * 0.5, 0.5], [2.5, 2.1, D * 0.5, 0.6], [2.5, 2.1, D * 0.8909, 0.35]], { stimmen: 1, an: 0.2, hell: 0.9 });
    for (const t of [0.7, 1.6, 2.5, 3.6]) trommel(b, r, t, 0.55, 62); dichter(b, 1.8); hall(b, 0.32, 1.5, [[360, 0.18]]); return b; } },
  tippen: { pegel: 0.34, fassungen: 3, hoechst: 2, abstand: 0.04, rang: 4, streu: 0.05, baue(r) {
    const b = feld(0.12); toene(b, 0, holz(r, r.von(620, 700), 0.013, 0.9), { r, weich: 0.0006 }); rauschen(b, r, 0, 0.01, { f: 2800, q: 0.8, amp: p => 0.35 * klang(0.05, 0.25)(p) }); wumm(b, 0, 330, 190, 0.012, 0.4, 0.008); return b; } },
};
export const NAMEN = Object.keys(KLAENGE);

const saatVon = (name, v) => { let h = 2166136261; for (const c of name + ':' + v) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Rechnet eine Fassung eines Geräusches: { daten: Float32Array, rate }. Läuft auch in Node (Prüfung, Hörproben). */
export function berechneKlang(name, v = 0) { const k = KLAENGE[name] || NOTEN[name]; return k ? { daten: k.roh ? k.baue(zufallAus(saatVon(name, v)), v) : fertig(k.baue(zufallAus(saatVon(name, v)), v), 0.8, k.blende || 0.03), rate: RATE } : null; }

/* ======================== Musik: Noten und Setzer ======================== */
// Eigene, laufend neu gewürfelte Musik in d-Moll. Ruhig: Liegeton, Bergwind, einzelne Zupftöne.
// Kampf: Handtrommeln und tiefe Streicher auf demselben Puls. So klingt der Wechsel mitten im Takt richtig.
const TON = m => 440 * Math.pow(2, (m - 69) / 12);
const HARFE = [50, 57, 64, 71], STREICH = [38, 43, 48], SCHLEIFE = 8;
const NOTEN = {
  m_harfe: { fassungen: 4, blende: 0.2, baue(r, v) { const b = feld(2.6), f = TON(HARFE[v]); saite(b, r, 0, f, { amp: 0.8, hell: 0.34, halten: 0.9965 - v * 0.0004, dauer: 2.4 }); toene(b, 0, holz(r, 190, 0.02, 0.1), { r }); hall(b, 0.35, 1.4); return b; } },
  m_streich: { fassungen: 3, blende: 0.04, baue(r, v) {
    const b = feld(0.75), f = TON(STREICH[v]); for (let s = 0; s < 3; s++) { let ph = r(), l1 = 0, l2 = 0; const ff = f * (1 + (s - 1) * 0.005); for (let i = 0; i < 0.42 * RATE; i++) { const t = i / RATE, h = Math.min(1, t / 0.018) * Math.exp(-t / 0.13); ph += ff / RATE; if (ph >= 1) ph -= 1; const c = klemme(TAU * (700 + 3000 * h) / RATE, 0, 0.8); l1 += (2 * ph - 1 + (r() - 0.5) * 0.25 - l1) * c; l2 += (l1 - l2) * c; b[i] += l2 * h; } }
    hall(b, 0.16, 0.6); return b; } },
  m_trommel: { fassungen: 4, blende: 0.05, baue(r, v) { const b = feld(0.9); if (v < 2) trommel(b, r, 0, 1, v ? 70 : 66); else { trommel(b, r, 0, 0.4, 128); rauschen(b, r, 0, 0.05, { f: 1700, q: 0.8, amp: p => 0.6 * klang(0.03, 0.2)(p) }); } hall(b, 0.22, 0.8); return b; } },
  m_liege: { fassungen: 2, roh: true, baue(r, v) {                               // 8-s-Schleife: Tonhöhen und Schwebungen gehen darin glatt auf
    const n = SCHLEIFE * RATE, b = new Float32Array(n), rund = f => Math.round(f * SCHLEIFE) / SCHLEIFE;
    const teile = v ? [[73.42, 0.5], [110, 0.42], [146.83, 0.3], [155.56, 0.05], [220, 0.16], [293.66, 0.07]] : [[73.42, 0.4], [110, 0.34], [146.83, 0.32], [220, 0.2], [293.66, 0.12], [329.63, 0.05], [440, 0.05]];
    for (const [f, a] of teile) for (let k = 1; k <= 7; k++) {
      const w = TAU * rund(f * k + (k - 1) * 0.125) / RATE, p0 = r() * TAU, s = TAU * (1 + Math.floor(r() * 3)) / n, p1 = r() * TAU, h = a / Math.pow(k, 1.45) * (k * f < 260 ? 0.4 : 1);
      const c = 2 * Math.cos(w); let y1 = Math.sin(p0 - w), y2 = Math.sin(p0 - 2 * w), g = 0, dg = 0;                     // Sinus durch Fortschreiben, spart Rechenzeit
      for (let i = 0; i < n; i++) { if (!(i & 127)) { g = h * (0.62 + 0.38 * Math.sin(s * i + p1)); dg = (h * (0.62 + 0.38 * Math.sin(s * (i + 128) + p1)) - g) / 128; } const y = c * y1 - y2; y2 = y1; y1 = y; b[i] += y * g; g += dg; }
    }
    const wind = feld(SCHLEIFE + 1), wn = wind.length; rauschen(wind, r, 0, SCHLEIFE + 1, { f: kurve(0, 420, 0.3, 700, 0.55, 380, 0.8, 620, 1, 420), q: 1.6, amp: kurve(0, 0.16, 0.3, 0.42, 0.55, 0.14, 0.8, 0.34, 1, 0.16) });
    for (let i = 0; i < n; i++) { const u = i < RATE ? i / RATE : 1; b[i] += (v ? 0.7 : 1.5) * (wind[i] * Math.sqrt(u) + (i < RATE && n + i < wn ? wind[n + i] * Math.sqrt(1 - u) : 0)); }
    let m = 0; for (const x of b) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) b[i] *= 0.5 / m; return b; } },
};
const PULS = 60 / 88 / 2;                                                       // eine Achtel in s
const LEITER = [0, 2, 3, 5, 7, 9, 10];                                          // d-dorisch, Halbtöne über d
const AKKORDE = { d: [0, 3, 7], C: [10, 2, 5], F: [3, 7, 10], g: [5, 8, 0], a: [7, 10, 2], B: [8, 0, 3] };
const FOLGE = { d: 'dCFgB', C: 'dFg', F: 'CgdB', g: 'daC', a: 'dB', B: 'CFa' };

function erzeugeSetzer(r) {
  let schritt = 0, akkord = 'd', lage = 7, rest = 0, muster = 0;
  const grund = () => { const g = AKKORDE[akkord][0]; return g > 7 ? g - 12 : g; };
  return function setze(kampf) {                                               // liefert die Töne der nächsten Achtel: [Klang, Tonhöhe, Stärke, Seite]
    const aus = [], s = schritt % 8, takt = Math.floor(schritt / 8);
    if (s === 0 && takt % (kampf ? 2 : 2) === 0) { const f = FOLGE[akkord]; akkord = takt % 8 === 0 ? 'd' : f[Math.floor(r() * f.length)]; muster = Math.floor(r() * 3); if (!kampf) rest = r() < 0.72 ? 2 + Math.floor(r() * 4) : 0; }
    if (kampf) {
      const tief = [[1, 0, 0, 0.7, 0, 0, 0.85, 0], [1, 0, 0.55, 0, 0.8, 0, 0, 0.5], [1, 0, 0, 0.75, 0, 0.5, 0.8, 0]][muster][s], hoch = s % 2 ? 0.34 : (s === 4 ? 0.6 : 0.16);
      if (tief) aus.push(['m_trommel', r() < 0.5 ? 0 : 1, tief * r.von(0.85, 1), 0]); if (r() < 0.82) aus.push(['m_trommel', 2 + (s & 1), hoch * r.von(0.6, 1), s % 2 ? 0.25 : -0.2]);
      const w = [0, 0, 7, 0, 0, 7, 0, takt % 2 ? 3 : -2][s], akz = s === 0 ? 1 : s === 3 || s === 6 ? 0.85 : 0.55; aus.push(['m_streich', 38 + grund() + (w === 3 ? AKKORDE[akkord][1] - AKKORDE[akkord][0] : w), akz * r.von(0.85, 1), -0.15]);
      if (takt % 4 === 3 && s === 4 && r() < 0.6) aus.push(['m_harfe', 62 + AKKORDE[akkord][1] % 12, 0.4, 0.3]);
    } else {
      if (s === 0 && takt % 2 === 0) aus.push(['m_harfe', 50 + grund(), 0.62, -0.25]);
      if (rest > 0 && s % 2 === 0 && (takt % 2 || s > 1) && r() < 0.52) {          // kurze Tonfolge, meist schrittweise, endet gern im Akkord
        rest--; lage = klemme(lage + [-2, -1, -1, 1, 1, 2, 3, -3][Math.floor(r() * 8)], 3, 12); let h = LEITER[lage % 7] + 12 * Math.floor(lage / 7);
        if (!rest) { const ziel = AKKORDE[akkord].map(a => a % 12); let best = h; for (const d of [0, -1, 1, -2, 2, -3, 3]) if (ziel.includes(((h + d) % 12 + 12) % 12)) { best = h + d; break; } h = best; }
        aus.push(['m_harfe', 50 + h, r.von(0.4, 0.62), r.von(0.05, 0.35)]);
      }
    }
    schritt++; return aus;
  };
}

/* ======================== Abspielen ======================== */
const DECKEL = 0.89;                                                          // −1 dBFS: lauter kann die Summe nie werden
const STIMMEN_HOECHST = 18, MUSIK = 1.35, HELFER = 'grenzwacht-ton';

export function erzeugeTon({ kontext = null, selbstEntsperren = true, saat = (Date.now() ^ 0x5bd1e995) >>> 0 } = {}) {
  const r = zufallAus(saat), welt = typeof window !== 'undefined' ? window : null, dok = typeof document !== 'undefined' ? document : null;
  const laut = { musik: 0.5, effekte: 0.8 }, ohr = { x: 0.6, z: 4 };
  const zaehler = { gespielt: 0, zusammengefasst: 0, verdraengt: 0, abgewiesen: 0, hoechsteStimmen: 0, unbekannt: [] };
  let ctx = null, stumm = false, entsperrt = false, kaputt = false, stimmung = 'ruhig', uhr = null, ruheUhr = null, naechste = 0, setze = null, k = null;
  const stimmen = [], letzteFassung = {}, letzte = {}, puffer = new Map(), roh = new Map();

  /* --- Klänge vorbereiten --- */
  const schluessel = (name, v) => name + v;
  function rechne(name, v) { const s = schluessel(name, v); if (!roh.has(s) && !puffer.has(s)) roh.set(s, berechneKlang(name, v).daten); return s; }
  function hole(name, v) {
    const s = rechne(name, v); let p = puffer.get(s);
    if (!p) { const d = roh.get(s); p = ctx.createBuffer(1, d.length, RATE); p.getChannelData(0).set(d); puffer.set(s, p); roh.delete(s); }
    return p;
  }
  const auftraege = [];
  for (let v = 0; v < 6; v++) for (const n of ['tippen', 'sehne', 'einschlag', 'ork_treffer', 'ork_tod', 'gold', 'kaufen', 'horn', 'stufe', 'tor', 'krit', 'hagel', 'ork_bruellen']) if (v < KLAENGE[n].fassungen) auftraege.push([n, v]);
  auftraege.splice(12, 0, ...Object.keys(NOTEN).flatMap(n => Array.from({ length: NOTEN[n].fassungen }, (_, v) => [n, v])));
  auftraege.push(['sieg', 0], ['niederlage', 0]); const gesamt = auftraege.length;                                                       // braucht man frühestens nach Minuten
  // Gerechnet wird in einem Hintergrund-Worker (diese Datei selbst), damit das Laden nicht ruckelt. Geht das nicht, in Stücken auf der Seite.
  let helfer = null, offen = null, wache = null;
  const bereit = (name, v) => { const s = schluessel(name, v); return puffer.has(s) || roh.has(s); };
  const vorziehen = name => { for (let i = auftraege.length - 1; i > 0; i--) if (auftraege[i][0] === name && auftraege[i][1] === 0) auftraege.unshift(...auftraege.splice(i, 1)); };
  function ohneHelfer() { clearTimeout(wache); if (!helfer) return; helfer.terminate(); helfer = null; if (offen) auftraege.unshift(offen); offen = null; vorrechnen(); }
  function vorrechnen() {
    clearTimeout(wache); offen = auftraege.shift() || null; if (!offen) { helfer?.terminate(); helfer = null; return; }
    if (helfer) { helfer.postMessage(offen); wache = setTimeout(ohneHelfer, 9000); return; }
    try { rechne(...offen); } catch { /* wird beim Abspielen erneut versucht */ } offen = null; setTimeout(vorrechnen, 12);
  }
  if (welt && !kontext) {
    try { helfer = new Worker(import.meta.url, { type: 'module', name: HELFER }); helfer.onmessage = ({ data }) => { roh.set(schluessel(data.name, data.v), data.daten); offen = null; vorrechnen(); }; helfer.onerror = ev => { ev.preventDefault?.(); ohneHelfer(); }; } catch { helfer = null; }
    setTimeout(vorrechnen, helfer ? 0 : 30);
  }

  /* --- Mischpult: Effekte + Musik → Verdichter → Begrenzer → Ausgang --- */
  function baue(c) {
    ctx = c; const G = (wert, ziel) => { const g = ctx.createGain(); g.gain.value = wert; g.connect(ziel); return g; };
    k = {}; k.aus = G(stumm ? 0 : 1, ctx.destination);
    const deckel = ctx.createWaveShaper(), n = 4097, w = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x); w[i] = Math.sign(x) * (a < 0.62 ? a : 0.62 + (DECKEL - 0.62) * Math.tanh((a - 0.62) / (DECKEL - 0.62))); }
    deckel.curve = w; deckel.connect(k.aus); k.vorDeckel = G(0.5, deckel);                                                       // Kennlinie deckt ±2 ab
    k.verdichter = ctx.createDynamicsCompressor(); const V = k.verdichter; V.threshold.value = -15; V.knee.value = 12; V.ratio.value = 5; V.attack.value = 0.004; V.release.value = 0.16;
    k.nach = G(0.95, k.vorDeckel); V.connect(k.nach);                                                                           // mit der eingebauten Anhebung des Verdichters rund +6 dB
    k.effekte = G(pegelVon(laut.effekte), V); k.ducken = G(1, V); k.musik = G(pegelVon(laut.musik) * MUSIK, k.ducken);
    k.ruhig = G(stimmung === 'ruhig' ? 1 : 0, k.musik); k.kampf = G(stimmung === 'kampf' ? 1 : 0, k.musik);
  }
  const pegelVon = x => x * x;                                                // Regler wirken so gleichmäßiger
  const jetzt = () => ctx.currentTime;
  const sanft = (param, wert, zeit) => { try { param.cancelScheduledValues(jetzt()); param.setTargetAtTime(wert, jetzt(), zeit); } catch { param.value = wert; } };

  function entsperren() {
    if (kaputt) return false;
    try {
      if (!ctx) {
        const AC = kontext ? null : welt && (welt.AudioContext || welt.webkitAudioContext); if (!kontext && !AC) { kaputt = true; return false; }
        try { if (!kontext && navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* nur iOS: eigene Musik des Spielers läuft weiter */ }
        baue(kontext || new AC({ latencyHint: 'interactive' }));
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, RATE); s.connect(ctx.destination); s.start(0);           // iOS gibt den Ton erst nach einem Start in der Berührung frei
      }
      entsperrt = true; abgleich(); return true;
    } catch { kaputt = !ctx; return false; }
  }
  const versteckt = () => !!(dok && dok.visibilityState === 'hidden');
  const sollLaufen = () => entsperrt && !stumm && !versteckt();
  function abgleich() {                                                         // hält oder startet den Ton passend zu Stummschaltung und Hintergrund
    if (!ctx || kontext) { if (ctx) musikAn(); return; }
    clearTimeout(ruheUhr); sanft(k.aus.gain, stumm ? 0 : 1, 0.02);
    if (sollLaufen()) { if (ctx.state !== 'running') Promise.resolve(ctx.resume()).catch(() => {}); musikAn(); }
    else { musikAus(); const halte = () => { if (!sollLaufen() && ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(() => {}); }; if (versteckt()) halte(); else ruheUhr = setTimeout(halte, 250); }
  }
  if (dok) {
    dok.addEventListener('visibilitychange', abgleich);
    // Erste Berührung, und erneut nach Anruf oder Hintergrund: iOS erlaubt das Weiterlaufen oft nur in einer Berührung
    const wecken = () => { if (!entsperrt ? selbstEntsperren : ctx && !stumm && ctx.state !== 'running') entsperren(); };
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) dok.addEventListener(e, wecken, { capture: true, passive: true });
    welt.addEventListener('pageshow', abgleich);
  }

  /* --- Geräusche --- */
  function raeume(t) { for (let i = stimmen.length - 1; i >= 0; i--) if (stimmen[i].ende <= t) stimmen.splice(i, 1); }
  function verdraenge(s, t) { s.weg = true; try { s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, 0.012); s.quelle.stop(t + 0.08); } catch { /* schon zu Ende */ } stimmen.splice(stimmen.indexOf(s), 1); zaehler.verdraengt++; }
  function spiele(name, { ort = null, staerke = 1 } = {}) {
    const K = Object.prototype.hasOwnProperty.call(KLAENGE, name) ? KLAENGE[name] : null;
    if (!K) { if (zaehler.unbekannt.length < 20 && !zaehler.unbekannt.includes(name)) zaehler.unbekannt.push(name); return false; }
    if (!ctx || stumm || laut.effekte <= 0 || !(kontext || ctx.state === 'running')) return false;
    try {
      const t = jetzt(); raeume(t); staerke = klemme(zahlOder(staerke, 1), 0, 1.6); if (!staerke) return false;
      const vor = letzte[name];
      if (vor && t - vor.start < K.abstand) {                                     // dicht aufeinander: eine Stimme, etwas kräftiger
        vor.mehr++; zaehler.zusammengefasst++; if (!vor.weg && vor.ende > t) vor.g.gain.setTargetAtTime(vor.pegel * Math.min(1.5, 1 + 0.18 * vor.mehr), t, 0.01); return true;
      }
      let v = Math.floor(r() * K.fassungen); if (K.fassungen > 1 && v === letzteFassung[name]) v = (v + 1) % K.fassungen;
      if (helfer && !bereit(name, v)) { v = 0; while (v < K.fassungen && !bereit(name, v)) v++; if (v === K.fassungen) { vorziehen(name); return false; } }        // noch nicht gerechnet: andere Fassung nehmen
      letzteFassung[name] = v;
      const gleiche = stimmen.filter(s => s.name === name); if (gleiche.length >= K.hoechst) verdraenge(gleiche[0], t);
      if (stimmen.length >= STIMMEN_HOECHST) { let opfer = stimmen[0]; for (const s of stimmen) if (s.rang < opfer.rang) opfer = s; if (opfer.rang > K.rang) { zaehler.abgewiesen++; return false; } verdraenge(opfer, t); }
      const q = ctx.createBufferSource(); q.buffer = hole(name, v); const tempo = 1 + (r() * 2 - 1) * K.streu; q.playbackRate.value = tempo;
      const g = ctx.createGain(); let pegel = K.pegel * staerke * (K.streu ? r.von(0.86, 1.08) : 1) / (1 + 0.16 * Math.min(4, gleiche.length)), letztes = g;
      const x = ort ? zahlOder(ort.x, NaN) : NaN, z = ort ? zahlOder(ort.z, NaN) : NaN; let hell = K.streu ? r.von(7500, 15000) : 0;
      if (x === x && z === z) {
        const weit = Math.hypot(x - ohr.x, (z - ohr.z) * 0.85); pegel /= 1 + Math.pow(weit / 15, 1.5); hell = Math.min(hell || 15000, 15000 / (1 + Math.pow(weit / 9, 1.6)));
        if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = klemme((x - ohr.x) / 11, -0.7, 0.7); g.connect(p); letztes = p; }
      }
      g.gain.value = pegel; if (hell) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hell; f.Q.value = 0.4; q.connect(f); f.connect(g); } else q.connect(g);
      letztes.connect(k.effekte); q.start(t); q.onended = () => { try { letztes.disconnect(); } catch { /* egal */ } };
      const s = { name, quelle: q, g, pegel, rang: K.rang, start: t, ende: t + q.buffer.duration / tempo, mehr: 0, weg: false }; stimmen.push(s); letzte[name] = s;
      if (K.duckt) { const d = k.ducken.gain; d.cancelScheduledValues(t); d.setTargetAtTime(K.duckt, t, 0.06); d.setTargetAtTime(1, t + q.buffer.duration * 0.7, 0.6); }
      zaehler.gespielt++; zaehler.hoechsteStimmen = Math.max(zaehler.hoechsteStimmen, stimmen.length); return true;
    } catch { return false; }                                                   // Ton darf das Spiel nie anhalten
  }

  /* --- Musik --- */
  let liege = null; const notenAktiv = [];
  function note(name, v, rate, st, seite, t, ziel) {
    if (helfer && !bereit(name, v)) return;
    const q = ctx.createBufferSource(); q.buffer = hole(name, v); q.playbackRate.value = rate; const g = ctx.createGain(); g.gain.value = st; q.connect(g); let l = g;
    if (seite && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = seite; g.connect(p); l = p; }
    l.connect(ziel); q.start(t); q.onended = () => { try { l.disconnect(); } catch { /* egal */ } }; notenAktiv.push(t + q.buffer.duration / rate);
  }
  const naechstliegend = (liste, m) => { let b = 0; for (let i = 1; i < liste.length; i++) if (Math.abs(liste[i] - m) < Math.abs(liste[b] - m)) b = i; return b; };
  const MISCHUNG = { m_harfe: 0.5, m_streich: 0.42, m_trommel: 0.62 };
  function planen(vorlauf = 1.1) {                                              // Vorlauf überbrückt Ruckler beim Zeichnen
    if (!ctx || laut.musik <= 0 || stimmung === 'aus') return;
    try {
      const t = jetzt(); for (let i = notenAktiv.length - 1; i >= 0; i--) if (notenAktiv[i] < t) notenAktiv.splice(i, 1);
      if (!liege && helfer && !(bereit('m_liege', 0) && bereit('m_liege', 1))) return;
      if (!liege) { liege = [0, 1].map(v => { const q = ctx.createBufferSource(), g = ctx.createGain(); q.buffer = hole('m_liege', v); q.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v ? 0.34 : 0.4, t + 2.5); q.connect(g); g.connect(v ? k.kampf : k.ruhig); q.start(t); return { q, g }; }); naechste = Math.max(naechste, t + 1.2); }
      if (!setze) setze = erzeugeSetzer(r);
      if (naechste < t) naechste = t + 0.06;                                      // nach einer Unterbrechung nicht nachholen
      while (naechste < t + vorlauf) {
        const kampf = stimmung === 'kampf';
        for (const [n, m, st, seite] of setze(kampf)) {
          const versatz = naechste + r.von(0, 0.012), pegel = st * MISCHUNG[n], ziel = kampf ? k.kampf : k.ruhig;
          if (n === 'm_trommel') note(n, m, r.von(0.98, 1.02), pegel, seite, versatz, ziel);
          else { const L = n === 'm_harfe' ? HARFE : STREICH, v = naechstliegend(L, m); note(n, v, Math.pow(2, (m - L[v]) / 12), pegel, seite, versatz, ziel); }
        }
        naechste += PULS;
      }
    } catch { /* ohne Musik weiter */ }
  }
  function musikAn() { if (kontext) return; if (!uhr && laut.musik > 0 && stimmung !== 'aus') { uhr = setInterval(planen, 220); planen(0.5); } }
  function musikAus() { clearInterval(uhr); uhr = null; }
  const STIMMUNGEN = { ruhig: 'ruhig', pause: 'ruhig', kampf: 'kampf', welle: 'kampf', aus: 'aus', sieg: 'ruhig', niederlage: 'aus' };
  function setzeStimmung(s) {
    const neu = Object.prototype.hasOwnProperty.call(STIMMUNGEN, s) ? STIMMUNGEN[s] : null; if (!neu || neu === stimmung) return; stimmung = neu; if (!ctx) return;
    sanft(k.ruhig.gain, neu === 'ruhig' ? 1 : 0, neu === 'ruhig' ? 1.2 : 0.7); sanft(k.kampf.gain, neu === 'kampf' ? 1 : 0, neu === 'kampf' ? 0.5 : 0.9);
    if (neu === 'aus') musikAus(); else if (sollLaufen()) musikAn();
  }

  const T = {
    entsperren, spiele: (name, angaben) => spiele(name, angaben || {}),
    lautstaerke(a) {
      if (a && typeof a === 'object') {
        for (const n of ['musik', 'effekte']) if (Number.isFinite(a[n])) laut[n] = klemme(a[n], 0, 1);
        if (ctx) { sanft(k.effekte.gain, pegelVon(laut.effekte), 0.03); sanft(k.musik.gain, pegelVon(laut.musik) * MUSIK, 0.05); if (laut.musik <= 0) musikAus(); else if (sollLaufen()) musikAn(); }
      }
      return { ...laut };
    },
    stumm(b) { stumm = b === undefined ? stumm : !!b; if (ctx) { if (stumm) for (const s of stimmen.slice()) s.weg = true; abgleich(); } return stumm; },
    stimmung(s) { if (s !== undefined) setzeStimmung(s); return stimmung; },
    hoerer(x, z) { ohr.x = zahlOder(x, ohr.x); ohr.z = zahlOder(z, ohr.z); },
    zustand() { if (ctx) raeume(jetzt()); return { bereit: entsperrt && !kaputt, lauf: ctx ? ctx.state : 'keiner', stumm, stimmung, ...laut, stimmen: stimmen.length, noten: notenAktiv.length, vorgerechnet: gesamt - auftraege.length - (offen ? 1 : 0), helfer: !!helfer, gesamt, ...zaehler, unbekannt: zaehler.unbekannt.slice() }; },
    _planen: planen, _knoten: () => k,
  };
  if (kontext) entsperren();
  return T;
}

/* Dieselbe Datei als Worker: rechnet Klänge auf Zuruf */
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope && self.name === HELFER)
  self.onmessage = ({ data: [name, v] }) => { const { daten } = berechneKlang(name, v); self.postMessage({ name, v, daten }, [daten.buffer]); };
