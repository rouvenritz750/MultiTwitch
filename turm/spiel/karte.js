// Grenzwacht – Karte der Demo: Weg, Tor, Schützenplätze, Spielfeld. Einzige Quelle dieser Werte für WELT, LOGIK, KERN und OBERFLÄCHE.
//
// Ohne Importe (auch kein three.js), läuft im Browser und in Node.
// 1 Einheit = 2 m, Y oben. Die Kamera schaut von +Z (vorn) nach −Z (hinten). Die Gegner kommen hinten und laufen nach vorn zum Tor.
//
//   wegPunkt(s, quer, aus)   schreibt { x, z, dx, dz, dehnung } nach aus und gibt aus zurück. s = Strecke vom Anfang in Einheiten,
//                            quer = Versatz neben der Mitte (+ = in Laufrichtung links), (dx, dz) = Laufrichtung mit Länge 1,
//                            dehnung = so viel länger (> 1) oder kürzer ist die Bahn neben der Mitte
//   wegAbstand(x, z, aus?)   → { abstand, s }: Abstand zur Wegmitte und die Strecke dort
//   wegHoehe(s)              Höhe des Weges bei Strecke s (Gefälle hinten, eine Kuppe vor der Kehre), noch ohne Bodenrauschen

export const WEG = [[-5.5, -21], [-4.6, -17.5], [-1, -14.8], [3.4, -13], [5.2, -9.8], [3.2, -6.8], [-1, -5.6], [-4, -3.6], [-4.2, -0.6], [-1.6, 1.3], [1.8, 2.3], [3.4, 4.6], [3.4, 7.4]];
export const WEG_BREITE = 1.7;

// Tor am Ende des Weges und die Wehrmauer, die links und rechts anschließt
export const TOR = { x: 3.4, z: 7.75, breite: 2.06, hoehe: 0.95, mauer: { z: 7.75, vonX: -9, bisX: 11, hoehe: 0.95 } };

// Schützenplätze P1–P4: Mitte, Breite (x) und Tiefe (z) der Standfläche, Höhe über dem Boden
export const PLAETZE = [
  { name: 'P1', x: -0.6, z: 5.0, breite: 1.7, tiefe: 1.7, hoehe: 1.5 },
  { name: 'P2', x: 0.3, z: -2.1, breite: 1.7, tiefe: 1.7, hoehe: 1.5 },
  { name: 'P3', x: 0.9, z: -9.8, breite: 1.7, tiefe: 1.7, hoehe: 1.5 },
  { name: 'P4', x: 6.9, z: -3.4, breite: 1.7, tiefe: 1.7, hoehe: 1.5 },
];

// Fläche, auf der gespielt wird (Boden, Verteilung der Modelle, Grenzen der Kamera). Berge und Wald dürfen darüber hinausreichen.
export const FELD = { minX: -11, maxX: 11, minZ: -23, maxZ: 11 };

/* ---------- Weg: Catmull-Rom (zentripetal), nach echter Länge in gleiche Abstände geteilt ---------- */
const klemme = (v, a, b) => v < a ? a : v > b ? b : v, misch = (a, b, t) => a + (b - a) * t;
const stufe = (v, a, b) => { const t = klemme((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const winkel = a => Math.atan2(Math.sin(a), Math.cos(a));

function kurvenPunkt(t) {
  const l = WEG.length, p = (l - 1) * t; let i = Math.floor(p), w = p - i; if (w === 0 && i === l - 1) { i = l - 2; w = 1; }
  const p1 = WEG[i], p2 = WEG[i + 1], p0 = i > 0 ? WEG[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = i + 2 < l ? WEG[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
  const dt = (a, b) => ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.25, d0 = dt(p0, p1), d1 = dt(p1, p2), d2 = dt(p2, p3);
  return [0, 1].map(k => {
    const x0 = p0[k], x1 = p1[k], x2 = p2[k], x3 = p3[k];
    const t1 = ((x1 - x0) / d0 - (x2 - x0) / (d0 + d1) + (x2 - x1) / d1) * d1, t2 = ((x2 - x1) / d1 - (x3 - x1) / (d1 + d2) + (x3 - x2) / d2) * d1;
    return x1 + t1 * w + (-3 * x1 + 3 * x2 - 2 * t1 - t2) * w * w + (2 * x1 - 2 * x2 + t1 + t2) * w * w * w;
  });
}

const N = 900, [WX, WZ, WR, WB] = Array.from({ length: 4 }, () => new Float32Array(N + 1));      // Ort, Laufrichtung (0 = +Z), Biegung
export const WEG_LAENGE = (() => {
  const n = 12000, p = Array.from({ length: n + 1 }, (_, i) => kurvenPunkt(i / n)), l = new Float64Array(n + 1), nah = (i, d) => klemme(i + d, 0, N);
  for (let i = 1; i <= n; i++) l[i] = l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  for (let i = 0, k = 1; i <= N; i++) { const s = l[n] * i / N; while (k < n && l[k] < s) k++; const u = (s - l[k - 1]) / (l[k] - l[k - 1]); WX[i] = misch(p[k - 1][0], p[k][0], u); WZ[i] = misch(p[k - 1][1], p[k][1], u); }
  for (let i = 0; i <= N; i++) { const a = nah(i, -6), b = nah(i, 6); WR[i] = Math.atan2(WX[b] - WX[a], WZ[b] - WZ[a]); if (i) WR[i] = WR[i - 1] + winkel(WR[i] - WR[i - 1]); }
  for (let i = 0; i <= N; i++) { const a = nah(i, -1), b = nah(i, 1); WB[i] = (WR[b] - WR[a]) / (b - a) / (l[n] / N); }
  return l[n];
})();

export function wegPunkt(s, quer = 0, aus = {}) {
  const t = klemme(s / WEG_LAENGE, 0, 1) * N, i = Math.min(N - 1, Math.floor(t)), u = t - i, r = misch(WR[i], WR[i + 1], u), dx = Math.sin(r), dz = Math.cos(r);
  aus.x = misch(WX[i], WX[i + 1], u) + dz * quer; aus.z = misch(WZ[i], WZ[i + 1], u) - dx * quer; aus.dx = dx; aus.dz = dz;
  aus.dehnung = klemme(1 - misch(WB[i], WB[i + 1], u) * quer, 0.45, 1.8); return aus;
}

export function wegAbstand(x, z, aus = {}) {
  let d = Infinity, b = 0; for (let i = 0; i <= N; i += 4) { const e = (WX[i] - x) ** 2 + (WZ[i] - z) ** 2; if (e < d) { d = e; b = i; } }
  let s = b; const bis = Math.min(N, b + 4);
  for (let i = Math.max(0, b - 4); i < bis; i++) { const ax = WX[i], az = WZ[i], ex = WX[i + 1] - ax, ez = WZ[i + 1] - az, u = klemme(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1), e = (ax + ex * u - x) ** 2 + (az + ez * u - z) ** 2; if (e < d) { d = e; s = i + u; } }
  aus.abstand = Math.sqrt(d); aus.s = s / N * WEG_LAENGE; return aus;
}

export const wegHoehe = s => 1.5 * (1 - stufe(s, 1, 17)) + 0.32 * Math.exp(-(((s - 25) / 1.9) ** 2));
