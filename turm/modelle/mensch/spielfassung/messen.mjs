// Prüft, ob animation/skelett.js an Spiel- und Fernfassung dasselbe misst wie an der hohen Fassung (Bogen, Köcher, Busch, Zipfel).
//   node messen.mjs [1 2 3]      → Rückgabewert 1 bei NaN, fehlenden Knochen oder mehr als 6 mm Abweichung (Umhang 15 mm, sein Gitter wird nachträglich geglättet)
import { registerHooks } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const HIER = new URL('.', import.meta.url), ordner = p => pathToFileURL(p.replace(/\/*$/, '/')), MENSCH = new URL('../', HIER), QUELLE = process.env.QUELLE ? ordner(process.env.QUELLE) : MENSCH, ZIEL = process.env.ZIELORDNER ? ordner(process.env.ZIELORDNER) : MENSCH, TURM = new URL('../../../', HIER);
const DREI = new URL('../vendor/three/three.module.js', TURM).href;
registerHooks({ resolve: (s, c, n) => s === 'three' ? { url: DREI, shortCircuit: true } : n(s, c) });
globalThis.location = { href: MENSCH.href };
globalThis.fetch = async u => { const b = readFileSync(fileURLToPath(u)); return { ok: true, status: 200, json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
const { ladeBausatz } = await import(new URL('animation/skelett.js', TURM).href);
const zahlen = (o, weg = '', a = {}) => { if (typeof o === 'number') a[weg] = o; else if (o && typeof o === 'object') for (const k of Object.keys(o)) zahlen(o[k], weg + '.' + k, a); return a; };
const messe = s => ({ ...zahlen(s.bogen, 'bogen'), ...zahlen(s.federn, 'federn'), ...zahlen(s.rig.koecher, 'koecher'), ...Object.assign({}, ...s.knochen.map(k => zahlen(k.pos, 'knochen ' + k.name))) });
const NAME = process.env.NAME || 'mensch', DATEIEN = (process.env.DATEIEN || 'koerper.glb haare{}.glb kleidung{}.glb waffe{}.glb').split(' '); let schlecht = 0;
for (const nr of process.argv.slice(2).length ? process.argv.slice(2) : [1, 2, 3]) {
  const hoch = messe(await ladeBausatz({ basis: QUELLE.href, koerper: DATEIEN[0], gelenke: 'gelenke.json', teile: DATEIEN.slice(1, -1).map(d => d.replace('{}', nr)), waffe: DATEIEN.at(-1).replace('{}', nr) }));
  for (const art of ['spiel', 'fern']) {
    const d = new URL(`${NAME}${nr}_${art}.glb`, ZIEL).href; if (!existsSync(fileURLToPath(d))) continue;
    const s = await ladeBausatz({ basis: QUELLE.href, koerper: d, gelenke: 'gelenke.json', waffe: d }), m = messe(s); let max = 0, wo = '-', nan = [], weit = false, zuviel = [];
    for (const k of Object.keys(hoch)) { const e = Math.abs(hoch[k] - m[k]); if (!(e >= 0)) nan.push(k); else { if (e > (/umhang/.test(k) ? 0.015 : /achse/.test(k) ? 0.03 : /koecher/.test(k) ? 0.015 : 0.006)) { weit = true; zuviel.push(k); } if (e > max) { max = e; wo = k; } } }
    for (const { geo } of s.netze) if (geo.attributes.position.array.some(x => !(Math.abs(x) < 9)) || geo.attributes.skinWeight.array.some(x => !(x >= 0))) nan.push('Netz');
    console.log(`  Messung ${art} ${nr}: größte Abweichung ${(max * 1000).toFixed(1)} mm (${wo})${nan.length ? ' · FEHLT: ' + nan.slice(0, 6).join(', ') : ''}${weit ? ' · ZU WEIT: ' + zuviel.slice(0, 6).join(', ') : ''}`); if (nan.length || weit) schlecht = 1;
  }
}
process.exit(schlecht);
