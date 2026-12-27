// Grenzwacht – vorläufige Bühne mit derselben Schnittstelle wie welt.js (Vertrag). Dient als Ersatz, solange welt.js fehlt (?buehne=1).
// Gelände, Weg, vier Stände, Tor und Palisade aus vorschau/kampf.js, Bäume und Steine aus turm/modelle/natur_*.glb.
import * as THREE from 'three';
import { ladeGlb, teilGeometrie } from '../glb.js';
import { WEG_BREITE, TOR, PLAETZE, wegAbstand, wegHoehe } from './karte.js';

const V = THREE.Vector3, { clamp, smoothstep } = THREE.MathUtils;
const gitter = (x, z) => { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, i = Math.floor(x), j = Math.floor(z), w = t => t * t * (3 - 2 * t), u = w(x - i), v = w(z - j); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const wolke = (x, z) => gitter(x, z) * 0.55 + gitter(x * 2.1 + 9, z * 2.1) * 0.28 + gitter(x * 4.3, z * 4.3 + 5) * 0.17;

export async function erzeugeWelt(renderer, { qualitaet = 'mittel' } = {}) {
  const gruppe = new THREE.Group(); gruppe.name = 'welt';
  const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });

  /* ---------- Licht ---------- */
  const himmel = new THREE.Color(0xa9bac4), nebel = new THREE.Fog(0xa9bac4, 30, 70);
  let umgebung; { const u = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = new Float32Array(p.count * 3), f = new THREE.Color(), n = new V();
    for (let i = 0; i < p.count; i++) { n.fromBufferAttribute(p, i).normalize(); f.setHex(0x4a4634).lerp(new THREE.Color(0xb8cbdc), smoothstep(n.y, -0.15, 0.1)).lerp(new THREE.Color(0x7fa3c8), smoothstep(n.y, 0.2, 0.9)); const s = Math.pow(Math.max(0, n.dot(new V(0.5, 0.62, 0.6).normalize())), 24); c.set([f.r + s * 3, f.g + s * 2.6, f.b + s * 2], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); u.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));
    const pm = new THREE.PMREMGenerator(renderer); umgebung = pm.fromScene(u, 0.03).texture; pm.dispose(); g.dispose(); }
  const sonne = new THREE.DirectionalLight(0xfff0d8, 2.7); sonne.position.set(9, 15, 6); sonne.target.position.set(0.5, 0, -4);
  Object.assign(sonne.shadow.camera, { left: -13, right: 13, top: 15, bottom: -14, near: 1, far: 46 }); sonne.shadow.bias = -0.0006; sonne.shadow.normalBias = 0.018;
  gruppe.add(sonne, sonne.target, new THREE.HemisphereLight(0xcfe0f0, 0x5b5138, 0.55));

  /* ---------- Gelände ---------- */
  const BN = 120, BG = 44, BZ = -5, hoehen = new Float32Array((BN + 1) ** 2), abstand = new Float32Array((BN + 1) ** 2), _w = {};
  const roh = (x, z, w = wegAbstand(x, z, _w)) => {
    const d = w.abstand, eben = 1 - smoothstep(Math.max(Math.abs(x - 1), Math.abs(z - 6) * 1.3), 4.5, 7), frei = smoothstep(d, 0.8, 3) * (1 - eben);
    return wegHoehe(w.s) * (1 - 0.5 * smoothstep(d, 2, 8)) + frei * ((wolke(x * 0.3 + 20, z * 0.3 + 20) - 0.42) * 1.5 + smoothstep(d, 5, 15) * 1.2);
  };
  for (let j = 0; j <= BN; j++) for (let i = 0; i <= BN; i++) { const x = (i / BN - 0.5) * BG, z = (j / BN - 0.5) * BG + BZ, k = j * (BN + 1) + i; hoehen[k] = roh(x, z); abstand[k] = _w.abstand; }
  function rasterWert(feld, x, z) {
    const a = clamp((x / BG + 0.5) * BN, 0, BN - 1e-3), b = clamp(((z - BZ) / BG + 0.5) * BN, 0, BN - 1e-3), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, n = j * (BN + 1) + i;
    const h00 = feld[n], h10 = feld[n + 1], h01 = feld[n + BN + 1], h11 = feld[n + BN + 2];
    return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }
  const bodenHoehe = (x, z) => rasterWert(hoehen, x, z);
  const FB = { gras: new THREE.Color(0x59662f), gras2: new THREE.Color(0x7c7a42), erde: new THREE.Color(0xcdb389), erde2: new THREE.Color(0xa98d63) }, _erde = new THREE.Color(), _ton = new THREE.Color();
  const bodenTon = (x, z, q) => { const w = 1 - smoothstep(rasterWert(abstand, x, z) + (wolke(x * 2, z * 2) - 0.5) * 0.7, WEG_BREITE * 0.4, WEG_BREITE * 0.7); return q.copy(FB.gras).lerp(FB.gras2, wolke(x * 0.8 + 3, z * 0.8)).lerp(_erde.copy(FB.erde2).lerp(FB.erde, wolke(x * 1.5, z * 1.5 + 7)), Math.max(w, smoothstep(wolke(x * 0.9 + 40, z * 0.9), 0.62, 0.74) * 0.4)); };
  const bodenFarbe = (x, z) => bodenTon(x, z, _ton);
  { const g = new THREE.PlaneGeometry(BG, BG, BN, BN).rotateX(-Math.PI / 2).translate(0, 0, BZ), p = g.attributes.position, c = new Float32Array(p.count * 3), q = new THREE.Color();
    for (let i = 0; i < p.count; i++) { p.setY(i, hoehen[i]); bodenTon(p.getX(i), p.getZ(i), q); c.set([q.r, q.g, q.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 })); m.receiveShadow = true; m.name = 'boden'; gruppe.add(m); }

  /* ---------- Holzbauten ---------- */
  function balken(liste) {
    const pos = [], nor = [], far = [], f = new THREE.Color();
    for (const [b, h, t, x, y, z, rx = 0, ry = 0, rz = 0, farbe = 0x6d4d2e] of liste) {
      const g = new THREE.BoxGeometry(b, h, t).toNonIndexed().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
      f.setHex(farbe).multiplyScalar(0.82 + 0.36 * gitter(x * 7.3 + b * 3, z * 5.1 + y * 9)); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) far.push(f.r, f.g, f.b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(far, 3));
    const m = new THREE.Mesh(g, vc); m.castShadow = m.receiveShadow = true; m.name = 'buehne'; return m;
  }
  const PF = 0x59402a, PL = 0x80603c, bau = [], plaetze = PLAETZE.map(({ x: X, z: Z, breite: B, tiefe: T, hoehe }) => {
    const deck = Math.max(...[-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => bodenHoehe(X + a * B / 2, Z + b * T / 2)))) + hoehe, n = 8;
    for (let i = 0; i < n; i++) bau.push([B / n - 0.012, 0.06, T + 0.1, X - B / 2 + (i + 0.5) * B / n, deck - 0.03 - 0.008 * gitter(i + X, 7), Z, 0, 0, 0, PL]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = X + a * (B / 2 - 0.1), z = Z + b * (T / 2 - 0.1), y = bodenHoehe(x, z) - 0.2; bau.push([0.15, deck - 0.06 - y, 0.15, x, (deck - 0.06 + y) / 2, z, 0, 0, 0, PF]); }
    for (const b of [-1, 1]) { bau.push([B + 0.1, 0.12, 0.12, X, deck - 0.12, Z + b * (T / 2 - 0.1), 0, 0, 0, PF], [0.12, 0.12, T + 0.1, X + b * (B / 2 - 0.1), deck - 0.13, Z, 0, 0, 0, PF], [1.7, 0.08, 0.06, X, deck - 0.8, Z + b * (T / 2 - 0.1), 0, 0, b * 0.6, PF], [B, 0.07, 0.07, X, deck + 0.035, Z + b * T / 2, 0, 0, 0, PF], [0.07, 0.07, T, X + b * B / 2, deck + 0.035, Z, 0, 0, 0, PF]); }
    return { x: X, z: Z, deck };
  });
  const torH = bodenHoehe(TOR.x, TOR.z), fluegel = new THREE.Group(); fluegel.position.set(TOR.x, torH, TOR.z); gruppe.add(fluegel);
  { const pl = 0x755636, ei = 0x33353a, l = []; for (let i = 0; i < 9; i++) l.push([0.225, 0.95 + 0.05 * gitter(i, 3), 0.09, -0.92 + i * 0.23, 0.46, 0, 0, 0, 0, pl]);
    for (const y of [0.24, 0.74]) l.push([2.06, 0.13, 0.05, 0, y, -0.07, 0, 0, 0, PF], [2.06, 0.035, 0.012, 0, y, -0.1, 0, 0, 0, ei]); fluegel.add(balken(l));
    for (const a of [-1, 1]) bau.push([0.3, 1.5, 0.3, TOR.x + a * 1.18, torH + 0.6, TOR.z, 0, 0, 0, 0x4c3825]);
    for (let x = TOR.mauer.vonX; x < TOR.mauer.bisX; x += 0.24) { if (Math.abs(x - TOR.x) < 1.35) continue; const h = 0.95 + 0.14 * gitter(x * 5, 2), y = bodenHoehe(x, TOR.z); bau.push([0.225, h + 0.3, 0.2, x, y + h / 2 - 0.15, TOR.z, 0, 0.3 * (gitter(x * 9, 4) - 0.5), 0.05 * (gitter(x * 3, 9) - 0.5), pl]); } }
  gruppe.add(balken(bau));

  /* ---------- Bäume und Steine ---------- */
  const [baeume, steine] = await Promise.all(['natur_baeume', 'natur_steine'].map(n => ladeGlb(new URL(`../modelle/${n}.glb`, import.meta.url).href)));
  const setze = (glb, name, liste) => { const im = new THREE.InstancedMesh(teilGeometrie(glb.teile[name]), vc, liste.length), D = new THREE.Object3D(); liste.forEach(([x, z, g], i) => { D.position.set(x, bodenHoehe(x, z) - 0.05, z); D.rotation.y = x * 7 + z; D.scale.setScalar(g); D.updateMatrix(); im.setMatrixAt(i, D.matrix); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); gruppe.add(im); };
  const frei = (x, z, r) => PLAETZE.every(p => Math.hypot(p.x - x, p.z - z) > r), nadel = [[], [], []], fels = [[], []];
  for (let k = 0; k < 900 && nadel[0].length + nadel[1].length + nadel[2].length < 60; k++) { const x = (gitter(k * 3.7, 11) - 0.5) * 40, z = -26 + gitter(k * 5.3, 23) * 32, d = rasterWert(abstand, x, z); if (d < 3.6 + gitter(k, 31) * 3 || !frei(x, z, 3.5) || (z > -2 && Math.abs(x) < 9)) continue; nadel[k % 3].push([x, z, 0.85 + gitter(k, 5) * 0.6]); }
  nadel.forEach((l, i) => l.length && setze(baeume, 'nadel' + (i + 1), l));
  for (let k = 0; k < 200 && fels[0].length + fels[1].length < 16; k++) { const x = (gitter(k * 2.9, 71) - 0.5) * 22, z = -20 + gitter(k * 4.1, 53) * 24, d = rasterWert(abstand, x, z); if (d > 1.5 && d < 5 && frei(x, z, 1.7)) fels[k % 2].push([x, z, 0.18 + gitter(k, 8) * 0.35]); }
  fels.forEach((l, i) => l.length && setze(steine, ['fels1', 'fels2'][i], l));

  /* ---------- Tor ---------- */
  const T = { wackeln: 0, faellt: 0, anteil: 1 };
  const tor = {
    setzeZustand(a) { T.anteil = a; }, schlag() { T.wackeln = 1; }, stuerze() { T.faellt = T.faellt || 0.001; },
    zuruecksetzen() { T.faellt = T.wackeln = 0; T.anteil = 1; fluegel.rotation.set(0, 0, 0); },
  };
  function setzeQualitaet(q) { const an = q !== 'niedrig', n = q === 'hoch' ? 2048 : 1024; sonne.castShadow = an; if (sonne.shadow.mapSize.x !== n) { sonne.shadow.mapSize.set(n, n); sonne.shadow.map?.dispose(); sonne.shadow.map = null; } }
  setzeQualitaet(qualitaet);
  function update(dt) {
    if (T.wackeln > 0) T.wackeln = Math.max(0, T.wackeln - dt * 4);
    if (T.faellt) { T.faellt = Math.min(1, T.faellt + dt * (0.6 + 3 * T.faellt)); fluegel.rotation.x = T.faellt ** 2 * 1.5; }
    else fluegel.rotation.set(Math.sin(T.wackeln * 14) * 0.02 * T.wackeln + (1 - T.anteil) * 0.12, 0, (1 - T.anteil) * 0.04);
  }
  return { gruppe, bodenHoehe, bodenFarbe, plaetze, tor, sonne, umgebung, umgebungStaerke: 0.65, nebel, himmel, update, setzeQualitaet };
}
