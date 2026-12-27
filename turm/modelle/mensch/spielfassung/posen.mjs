// Rechnet alle Punkte der hohen Fassung in einige Extremposen um (gleiche Gewichte wie im Spiel: animation/skelett.js).
// bau.py nutzt die Posen für die Sichtbarkeit (was darf weg?) und als Fehlermaß beim Reduzieren (wo müssen Querringe bleiben?).
//   node posen.mjs <aus.bin> <aus.json> <datei.glb> …      (Dateien relativ zu turm/modelle/mensch/ oder $QUELLE)
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HIER = new URL('.', import.meta.url), MENSCH = process.env.QUELLE ? pathToFileURL(process.env.QUELLE.replace(/\/*$/, '/')) : new URL('../', HIER), TURM = new URL('../../../', HIER);
const DREI = new URL('../vendor/three/three.module.js', TURM).href;
registerHooks({ resolve: (s, c, n) => s === 'three' ? { url: DREI, shortCircuit: true } : n(s, c) });
globalThis.location = { href: MENSCH.href };
globalThis.fetch = async u => { const b = readFileSync(fileURLToPath(u)); return { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };

const THREE = await import(DREI);
const { ladeBausatz, neueFigur } = await import(new URL('animation/skelett.js', TURM).href);
const { ladeGlb } = await import(new URL('glb.js', TURM).href);
const { extremposen } = await import(new URL('posen.js', HIER).href);
const [aus, ausJson, ...dateien] = process.argv.slice(2);

const V = THREE.Vector3;
const satz = await ladeBausatz({ basis: MENSCH.href, koerper: 'koerper.glb', gelenke: 'gelenke.json' });
const figur = neueFigur(satz);
const POSEN = extremposen(satz.rig);
const matrizen = {};
for (const [n, knochen] of Object.entries(POSEN)) {
  figur.anwenden({ wurzel: [0, 0, 0], knochen }); figur.objekt.updateMatrixWorld(true);
  const inv = figur.innen.matrixWorld.clone().invert(), m = {};
  for (const k of satz.knochen) m[k.name] = inv.clone().multiply(figur.k[k.name].matrixWorld).multiply(new THREE.Matrix4().makeTranslation(-k.pos.x, -k.pos.y, -k.pos.z));
  matrizen[n] = m;
}
// Gewichte: so, wie der Bausatz sie dem Punkt gegeben hat (über die Lage nachgeschlagen). Zwei Bausätze, weil die offene
// linke Hand nur ohne Waffe vorkommt.
const MUNDTEIL = /^(kopf|kiefer)/, posen = Object.keys(POSEN), pt = new V(), tab = new Map(), schl = (x, y, z) => Math.round(x * 5e4) + ',' + Math.round(y * 5e4) + ',' + Math.round(z * 5e4);
const waffe = dateien.find(d => /waffe/.test(d)), rest = dateien.filter(d => d !== 'koerper.glb' && d !== waffe);
for (const w of waffe ? [waffe, null] : [null]) {
  const sz = await ladeBausatz({ basis: MENSCH.href, koerper: 'koerper.glb', gelenke: 'gelenke.json', teile: rest, waffe: w });
  const f = neueFigur(sz), eltern = Object.fromEntries(sz.knochen.map(k => [k.name, k.eltern]));
  const bekannt = n => { while (n && !matrizen.schritt[n]) n = eltern[n]; return n || 'hand_r'; };      // Umhang-, Bogen-, Buschknochen → Elternknochen
  const nam = sz.knochen.map(k => bekannt(k.name));
  for (const { geo } of sz.netze) {
    const P = geo.attributes.position, I = geo.attributes.skinIndex, G = geo.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) { const k = schl(P.getX(i), P.getY(i), P.getZ(i)); if (!tab.has(k)) tab.set(k, [0, 1, 2, 3].map(j => [nam[I.getComponent(i, j)], G.getComponent(i, j)]).filter(g => g[1] > 1e-4)); }
  }
  // Ober- und Unterlippe liegen bei geschlossenem Mund aufeinander: dort zählt zusätzlich das Teil
  for (const [name, b] of Object.entries(satz.rig.p.kiefer && sz.bereiche || {})) if (MUNDTEIL.test(name)) for (const { klasse, von, bis } of b) {
    const { geo } = sz.netze.find(n => n.klasse === klasse), P = geo.attributes.position, I = geo.attributes.skinIndex, G = geo.attributes.skinWeight;
    for (let i = von; i < bis; i++) tab.set(name + schl(P.getX(i), P.getY(i), P.getZ(i)), [0, 1, 2, 3].map(j => [nam[I.getComponent(i, j)], G.getComponent(i, j)]).filter(g => g[1] > 1e-4));
  }
}
const stuecke = [], liste = []; let laenge = 0;
for (const datei of dateien) {
  const glb = await ladeGlb(new URL(datei, MENSCH).href);
  for (const [name, prims] of Object.entries(glb.teile)) prims.forEach(({ geo }, i) => {
    const P = geo.attributes.position, n = P.count, o = new Float32Array(posen.length * n * 3); let ohne = 0;
    for (let j = 0; j < n; j++) {
      pt.fromBufferAttribute(P, j); let g = MUNDTEIL.test(name) && tab.get(name + schl(pt.x, pt.y, pt.z)) || tab.get(schl(pt.x, pt.y, pt.z)); if (!g) { ohne++; g = [['becken', 1]]; } let s = 0; for (const [, w] of g) s += w;
      posen.forEach((ps, q) => {
        let x = 0, y = 0, z = 0;
        for (const [b, w] of g) { const e = matrizen[ps][b].elements, f = w / s; x += f * (e[0] * pt.x + e[4] * pt.y + e[8] * pt.z + e[12]); y += f * (e[1] * pt.x + e[5] * pt.y + e[9] * pt.z + e[13]); z += f * (e[2] * pt.x + e[6] * pt.y + e[10] * pt.z + e[14]); }
        const a = (q * n + j) * 3; o[a] = x; o[a + 1] = y; o[a + 2] = z;
      });
    }
    liste.push({ datei, name, prim: i, n, ab: laenge, ohne }); laenge += o.length; stuecke.push(Buffer.from(o.buffer));
  });
}
writeFileSync(aus, Buffer.concat(stuecke)); writeFileSync(ausJson, JSON.stringify({ posen, liste }));
