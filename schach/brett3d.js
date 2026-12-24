// Schach 1.1 – 3D-Brett: Holzbrett (Nussbaum/Ahorn), Staunton-Figuren aus Sculta (modelle/figuren.glb),
// animierte Züge (Springer springen, geschlagene Figuren fliegen vom Brett), Kamera per Wischen drehen.
import * as THREE from 'three';

const TYPEN = { 1: 'bauer', 2: 'springer', 3: 'laeufer', 4: 'turm', 5: 'dame', 6: 'koenig' };
const OBEN = 0.36;              // Höhe der Brettoberfläche
const RAND = 0.62;              // Breite des Rahmens
const DAUER = 0.5;              // Sekunden pro Zug
const NEIGUNG = 0.98;           // Blickwinkel der Kamera (Bogenmaß über dem Tisch)

const posVon = sq => new THREE.Vector3((sq & 7) - 3.5, OBEN, 3.5 - (sq >> 4));
const leicht = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// ---------- Holztexturen ----------
function rnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function maserung(ctx, x, y, w, h, basis, dunkel, hell, seed, quer) {
  const r = rnd(seed);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = basis; ctx.fillRect(x, y, w, h);
  const lang = quer ? h : w, breit = quer ? w : h;
  const linien = Math.round(breit / 2.2);
  for (let i = 0; i < linien; i++) {
    const p = (i + r() * .8) / linien * breit;
    const amp = 1 + r() * 4, freq = (1 + r() * 2.5) / lang * Math.PI * 2, ph = r() * 6;
    ctx.strokeStyle = r() < .5 ? dunkel : hell;
    ctx.globalAlpha = .05 + r() * .16;
    ctx.lineWidth = .6 + r() * 1.8;
    ctx.beginPath();
    for (let t = 0; t <= lang; t += 6) {
      const q = p + Math.sin(t * freq + ph) * amp + Math.sin(t * freq * 3.1 + ph) * amp * .25;
      quer ? (t ? ctx.lineTo(x + q, y + t) : ctx.moveTo(x + q, y + t)) : (t ? ctx.lineTo(x + t, y + q) : ctx.moveTo(x + t, y + q));
    }
    ctx.stroke();
  }
  // ein paar Poren
  ctx.globalAlpha = .12; ctx.fillStyle = dunkel;
  for (let i = 0; i < w * h / 900; i++) ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 2, .8);
  ctx.restore(); ctx.globalAlpha = 1;
}

function brettTextur(maxAniso) {
  const N = 2048, ges = 8 + 2 * RAND, px = N / ges, f = px;       // Pixel pro Feld
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d');
  // Rahmen: Nussbaum, Gehrung an den Ecken
  maserung(ctx, 0, 0, N, N, '#4a2c1b', '#2a160c', '#6e4630', 11, false);
  const r0 = RAND * px;
  // Ahorn- und Nussbaumfelder
  for (let z = 0; z < 8; z++) for (let s = 0; s < 8; s++) {
    const x = r0 + s * f, y = r0 + z * f, hell = (z + s) % 2 === 0;
    hell ? maserung(ctx, x, y, f, f, '#e4c48f', '#b8925c', '#f6dfb2', 100 + z * 8 + s, (z + s) % 4 === 0)
         : maserung(ctx, x, y, f, f, '#6a3f24', '#3c2112', '#8a5734', 300 + z * 8 + s, (z + s) % 4 === 1);
  }
  // feine Fugen und Einlegestreifen
  ctx.strokeStyle = '#1f120a'; ctx.globalAlpha = .35; ctx.lineWidth = 1.2;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath(); ctx.moveTo(r0 + i * f, r0); ctx.lineTo(r0 + i * f, r0 + 8 * f); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r0, r0 + i * f); ctx.lineTo(r0 + 8 * f, r0 + i * f); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const streifen = (abst, farbe, breite) => { ctx.strokeStyle = farbe; ctx.lineWidth = breite; ctx.strokeRect(r0 - abst, r0 - abst, 8 * f + 2 * abst, 8 * f + 2 * abst); };
  streifen(5, '#e9d1a0', 4); streifen(10, '#24130a', 3); streifen(r0 * .8, '#d9b77a', 2.5);
  // Koordinaten (auf allen vier Seiten, oben/links für Schwarz gedreht)
  ctx.fillStyle = '#e8cf9b'; ctx.globalAlpha = .9;
  ctx.font = `600 ${Math.round(px * .26)}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const m = r0 * .45;
  for (let i = 0; i < 8; i++) {
    const L = 'abcdefgh'[i], Z = String(8 - i);
    const xs = r0 + (i + .5) * f;
    ctx.fillText(L, xs, N - m);
    ctx.fillText(Z, m, r0 + (i + .5) * f);
    ctx.save(); ctx.translate(xs, m); ctx.rotate(Math.PI); ctx.fillText(L, 0, 0); ctx.restore();
    ctx.save(); ctx.translate(N - m, r0 + (i + .5) * f); ctx.rotate(Math.PI); ctx.fillText(Z, 0, 0); ctx.restore();
  }
  ctx.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return t;
}

function seitenTextur(maxAniso) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  maserung(c.getContext('2d'), 0, 0, 1024, 128, '#3f2416', '#22120a', '#5d3a25', 7, false);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- kleiner GLB-Leser (für die von Sculta exportierten Figuren: Dreiecke, POSITION/NORMAL, Indizes) ----------
async function ladeGlb(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Modell nicht gefunden (' + res.status + ')');
  const buf = await res.arrayBuffer(), dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Keine GLB-Datei');
  let off = 12, json = null, bin = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), typ = dv.getUint32(off + 4, true);
    if (typ === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (typ === 0x004E4942) bin = off + 8;
    off += 8 + len;
  }
  if (!json || bin === null) throw new Error('GLB unvollständig');
  const TYP = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
  const GROESSE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const accessor = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYP[a.componentType], n = GROESSE[a.type];
    if (!T || !n || (v.byteStride && v.byteStride !== n * T.BYTES_PER_ELEMENT)) throw new Error('GLB-Format nicht unterstützt');
    const start = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
    return { daten: new T(buf.slice(start, start + a.count * n * T.BYTES_PER_ELEMENT)), n };
  };
  const geos = {};
  for (const node of json.nodes || []) {
    if (node.mesh == null) continue;
    const prim = json.meshes[node.mesh].primitives[0];
    const g = new THREE.BufferGeometry();
    const pos = accessor(prim.attributes.POSITION); g.setAttribute('position', new THREE.BufferAttribute(pos.daten, 3));
    if (prim.attributes.NORMAL != null) g.setAttribute('normal', new THREE.BufferAttribute(accessor(prim.attributes.NORMAL).daten, 3));
    if (prim.indices != null) g.setIndex(new THREE.BufferAttribute(accessor(prim.indices).daten, 1));
    geos[(node.name || json.meshes[node.mesh].name || '').toLowerCase()] = g;
  }
  return geos;
}

// ---------- weiche Studio-Umgebung für Spiegelungen ----------
function umgebung(renderer) {
  const sz = new THREE.Scene();
  const raum = new THREE.Mesh(new THREE.BoxGeometry(30, 14, 30), new THREE.MeshBasicMaterial({ color: 0x1b1712, side: THREE.BackSide }));
  raum.position.y = 5; sz.add(raum);
  const panel = (w, h, farbe, x, y, z, rx, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: farbe, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); sz.add(m);
  };
  panel(10, 6, new THREE.Color(2.6, 2.4, 2.1), -4, 11, 3, Math.PI / 2, 0);        // Softbox oben
  panel(6, 8, new THREE.Color(2.2, 2.1, 2), -14, 5, -2, 0, Math.PI / 2);     // Fenster links
  panel(5, 6, new THREE.Color(.9, 1, 1.3), 14, 4, 4, 0, -Math.PI / 2);       // kühles Licht rechts
  panel(30, 4, new THREE.Color(.25, .2, .16), 0, 0.2, 0, -Math.PI / 2, 0);    // warmer Boden
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(sz, 0.03).texture;
  pm.dispose();
  return env;
}

export async function erstelle(container, { onFeld }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block', touchAction: 'none' });

  const szene = new THREE.Scene();
  szene.background = new THREE.Color(0x0e1220);
  szene.fog = new THREE.Fog(0x0e1220, 18, 34);
  szene.environment = umgebung(renderer);
  szene.environmentIntensity = .85;
  const aniso = renderer.capabilities.getMaxAnisotropy();

  // Licht
  szene.add(new THREE.HemisphereLight(0xfff1dc, 0x1a1410, .35));
  const sonne = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sonne.position.set(-5, 11, 6); sonne.castShadow = true;
  sonne.shadow.mapSize.set(1024, 1024); sonne.shadow.bias = -0.0004; sonne.shadow.normalBias = 0.02;
  Object.assign(sonne.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 2, far: 25 });
  szene.add(sonne);
  const gegen = new THREE.DirectionalLight(0xbcd2ff, .5); gegen.position.set(6, 5, -7); szene.add(gegen);

  // Tisch
  const tisch = new THREE.Mesh(new THREE.CircleGeometry(22, 64), new THREE.MeshStandardMaterial({ color: 0x1a1d29, roughness: .95 }));
  tisch.rotation.x = -Math.PI / 2; tisch.receiveShadow = true; szene.add(tisch);

  // Brett: abgerundeter Korpus + Oberfläche mit Feldern
  const G = 8 + 2 * RAND, rr = .12;
  const form = new THREE.Shape();
  const h2 = G / 2 - rr;
  form.moveTo(-h2, -G / 2); form.lineTo(h2, -G / 2); form.quadraticCurveTo(G / 2, -G / 2, G / 2, -h2);
  form.lineTo(G / 2, h2); form.quadraticCurveTo(G / 2, G / 2, h2, G / 2); form.lineTo(-h2, G / 2);
  form.quadraticCurveTo(-G / 2, G / 2, -G / 2, h2); form.lineTo(-G / 2, -h2); form.quadraticCurveTo(-G / 2, -G / 2, -h2, -G / 2);
  const korpusGeo = new THREE.ExtrudeGeometry(form, { depth: OBEN - .1, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 4, curveSegments: 6 });
  korpusGeo.rotateX(-Math.PI / 2); korpusGeo.translate(0, .05, 0);
  const seite = seitenTextur(aniso); seite.repeat.set(.12, 1.2);
  const korpus = new THREE.Mesh(korpusGeo, new THREE.MeshPhysicalMaterial({ map: seite, roughness: .5, clearcoat: .7, clearcoatRoughness: .25 }));
  korpus.castShadow = korpus.receiveShadow = true; szene.add(korpus);
  const deckelMat = new THREE.MeshPhysicalMaterial({ map: brettTextur(aniso), roughness: .5, clearcoat: .5, clearcoatRoughness: .35 });
  const deckel = new THREE.Mesh(new THREE.PlaneGeometry(G - .02, G - .02), deckelMat);
  deckel.rotation.x = -Math.PI / 2; deckel.position.y = OBEN + .002; deckel.receiveShadow = true; szene.add(deckel);

  // Markierungen
  const markGruppe = new THREE.Group(); szene.add(markGruppe);
  const feldGeo = new THREE.PlaneGeometry(1, 1); feldGeo.rotateX(-Math.PI / 2);
  const punktGeo = new THREE.CircleGeometry(.16, 32); punktGeo.rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(.38, .47, 48); ringGeo.rotateX(-Math.PI / 2);
  const mark = (geo, farbe, deckkraft, add = false) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: farbe, transparent: true, opacity: deckkraft, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false }));
  const leuchtTextur = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.45, '#ffffff88'); g.addColorStop(1, '#fff0');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const schachMark = new THREE.Mesh(feldGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30, map: leuchtTextur, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  schachMark.scale.setScalar(1.5); schachMark.visible = false; szene.add(schachMark);

  // Figuren laden
  const geos = await ladeGlb(new URL('./modelle/figuren.glb', import.meta.url).href);
  for (const g of Object.values(geos)) {
    g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, 0);
    if (!g.attributes.normal) g.computeVertexNormals();
  }
  for (const t of Object.values(TYPEN)) if (!geos[t]) throw new Error('Figur fehlt im Modell: ' + t);
  const MAT = {
    1: new THREE.MeshPhysicalMaterial({ color: 0xf2e3c4, roughness: .32, clearcoat: .9, clearcoatRoughness: .12, sheen: .2, sheenColor: new THREE.Color(0xfff4dc) }),
    '-1': new THREE.MeshPhysicalMaterial({ color: 0x3a2820, roughness: .3, clearcoat: 1, clearcoatRoughness: .08 }),
  };
  const filzMat = new THREE.MeshStandardMaterial({ color: 0x1f4a2c, roughness: 1 });
  const filzGeo = new THREE.CylinderGeometry(.25, .25, .012, 32); filzGeo.translate(0, .006, 0);
  const skala = .92;   // Modell ist in Feldern gebaut (Turnierproportionen), etwas kleiner für die Übersicht

  function neueFigur(p, sq) {
    const farbe = p > 0 ? 1 : -1, typ = Math.abs(p);
    const g = new THREE.Group();
    const m = new THREE.Mesh(geos[TYPEN[typ]], MAT[farbe].clone());
    m.castShadow = true; m.receiveShadow = true; m.scale.setScalar(skala);
    if (typ === 2) {   // Springer schauen schräg nach vorn zur Brettmitte, damit man ihr Profil sieht
      const links = ((sq ?? 0) & 7) < 4;
      m.rotation.y = (farbe > 0 ? Math.PI / 2 : -Math.PI / 2) + (links ? -1 : 1) * farbe * .95;
    } else m.rotation.y = farbe > 0 ? 0 : Math.PI;
    const filz = new THREE.Mesh(filzGeo, filzMat); filz.position.y = -.006;
    g.add(filz, m); g.userData = { p, mesh: m };
    szene.add(g);
    return g;
  }

  // ---------- Kamera ----------
  const kamera = new THREE.PerspectiveCamera(34, 1, .1, 80);
  const ziel = new THREE.Vector3(0, 0, .2);
  let winkel = 0, winkelZiel = 0, neigung = NEIGUNG, neigungZiel = NEIGUNG, abstand = 17, drehBasis = 0;
  function kameraSetzen() {
    const a = drehBasis + winkel;
    kamera.position.set(Math.sin(a) * Math.cos(neigung) * abstand, Math.sin(neigung) * abstand, Math.cos(a) * Math.cos(neigung) * abstand);
    const z = ziel.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    kamera.lookAt(z);
  }

  function groesse() {
    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    kamera.aspect = w / h;
    // so weit weg, dass das ganze Brett ins Bild passt
    abstand = 17.5 * Math.max(1, 1.05 / Math.min(1.25, kamera.aspect));
    kamera.updateProjectionMatrix(); kameraSetzen(); bitte();
  }
  const ro = new ResizeObserver(groesse); ro.observe(container);

  // ---------- Zustand & Animation ----------
  let figuren = [];          // Gruppen auf dem Brett: userData { p, sq }
  const anims = [];          // { t0, dauer, schritt(k), fertig() }
  let auswahlFig = null, schachAn = false, aktiv = true, zeit = 0, laeuft = false;
  const uhr = new THREE.Clock();

  function bitte() { if (!laeuft && aktiv) { laeuft = true; uhr.getDelta(); requestAnimationFrame(schleife); } }
  function schleife() {
    if (!aktiv) { laeuft = false; return; }
    const dt = Math.min(.05, uhr.getDelta()); zeit += dt;
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i]; a.t += dt;
      const k = Math.min(1, Math.max(0, (a.t - (a.verz || 0)) / a.dauer));
      a.schritt(k);
      if (k >= 1) { anims.splice(i, 1); a.fertig && a.fertig(); }
    }
    // Kamera weich nachführen
    winkel += (winkelZiel - winkel) * Math.min(1, dt * 8);
    neigung += (neigungZiel - neigung) * Math.min(1, dt * 8);
    kameraSetzen();
    // ausgewählte Figur schwebt
    if (auswahlFig) {
      auswahlFig.position.y = OBEN + .22 + Math.sin(zeit * 3.2) * .05;
      auswahlFig.rotation.y = Math.sin(zeit * 1.6) * .12;
    }
    if (schachAn) schachMark.material.opacity = .55 + Math.sin(zeit * 6) * .35;
    for (const m of markGruppe.children) if (m.userData.puls) m.material.opacity = m.userData.basis * (.75 + Math.sin(zeit * 4) * .25);
    renderer.render(szene, kamera);
    const weiter = anims.length || auswahlFig || schachAn || Math.abs(winkelZiel - winkel) > .001 || Math.abs(neigungZiel - neigung) > .001 || markGruppe.children.some(m => m.userData.puls);
    if (weiter) requestAnimationFrame(schleife); else laeuft = false;
  }

  function staub(pos) {
    const m = mark(ringGeo, 0xfff3d6, .5, true);
    m.position.copy(pos).setY(OBEN + .01);
    szene.add(m);
    anims.push({ t: 0, dauer: .45, schritt: k => { m.scale.setScalar(.5 + k * 1.1); m.material.opacity = .45 * (1 - k); }, fertig: () => { szene.remove(m); m.material.dispose(); } });
  }

  function bewege(g, nachSq, verz) {
    const von = g.position.clone(), nach = posVon(nachSq);
    const dist = von.distanceTo(nach), typ = Math.abs(g.userData.p);
    const hoch = typ === 2 ? .9 + dist * .08 : .12 + dist * .05;
    const dauer = Math.min(.75, DAUER * (.7 + dist * .08));
    g.userData.sq = nachSq; g.userData.bewegt = true;
    anims.push({ t: 0, verz, dauer, schritt: k => {
      const e = leicht(k);
      g.position.lerpVectors(von, nach, e);
      g.position.y = OBEN + Math.sin(Math.PI * e) * hoch;
      g.rotation.z = typ === 2 ? Math.sin(Math.PI * e) * .25 * Math.sign(nach.x - von.x || 1) : 0;
      const quetsch = k > .92 ? 1 - Math.sin((k - .92) / .08 * Math.PI) * .06 : 1;
      g.scale.set(1 / Math.sqrt(quetsch), quetsch, 1 / Math.sqrt(quetsch));
    }, fertig: () => { g.position.copy(nach); g.rotation.set(0, 0, 0); g.scale.setScalar(1); g.userData.bewegt = false; staub(nach); } });
    return verz + dauer;
  }

  function wegfliegen(g, verz) {
    const start = g.position.clone();
    const seite = Math.sign(start.x || 1), mat = g.userData.mesh.material;
    mat.transparent = true;
    anims.push({ t: 0, verz, dauer: .55, schritt: k => {
      g.position.set(start.x + seite * k * 1.6, start.y + Math.sin(k * Math.PI) * .9 - k * k * .6, start.z);
      g.rotation.z = -seite * k * 1.4;
      mat.opacity = 1 - k * k;
    }, fertig: () => { szene.remove(g); mat.dispose(); } });
  }

  function erscheinen(g, verz) {
    g.scale.setScalar(.01);
    anims.push({ t: 0, verz, dauer: .35, schritt: k => { const s = k < .8 ? k / .8 * 1.12 : 1.12 - (k - .8) / .2 * .12; g.scale.setScalar(Math.max(.01, s)); } });
  }

  function figurenAbgleichen(brett, sofort) {
    const neu = [];
    for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } if (brett[sq]) neu.push({ sq, p: brett[sq] }); }
    const alt = figuren.slice(), bleibt = [], offen = [];
    for (const n of neu) {
      const i = alt.findIndex(g => g.userData.sq === n.sq && g.userData.p === n.p);
      if (i >= 0) bleibt.push(alt.splice(i, 1)[0]); else offen.push(n);
    }
    if (sofort) {
      for (const g of alt) { szene.remove(g); g.userData.mesh.material.dispose(); }
      for (const n of offen) { const g = neueFigur(n.p, n.sq); g.position.copy(posVon(n.sq)); g.userData.sq = n.sq; bleibt.push(g); }
      figuren = bleibt; return;
    }
    // passende Figuren bewegen (gleiche Art, kürzester Weg)
    const ziele = new Set(), bewegt = [];
    let ende = 0;
    for (const n of offen.slice()) {
      let best = -1, bd = 1e9;
      alt.forEach((g, i) => { if (g.userData.p !== n.p) return; const d = posVon(g.userData.sq).distanceTo(posVon(n.sq)); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) {
        const g = alt.splice(best, 1)[0];
        bewegt.push([g, n.sq]); ziele.add(n.sq);
        offen.splice(offen.indexOf(n), 1);
      }
    }
    bewegt.forEach(([g, sq], i) => { ende = Math.max(ende, bewege(g, sq, i * .12)); bleibt.push(g); });
    // geschlagene Figuren fliegen weg, wenn die schlagende ankommt
    for (const g of alt) wegfliegen(g, ziele.has(g.userData.sq) ? Math.max(0, ende - .12) : .05);
    // neue Figuren (Umwandlung) erscheinen
    for (const n of offen) { const g = neueFigur(n.p, n.sq); g.position.copy(posVon(n.sq)); g.userData.sq = n.sq; erscheinen(g, ende); bleibt.push(g); }
    figuren = bleibt;
  }

  let letzterStand = null, gedreht = null;
  function update(s) {
    const schluessel = Array.from(s.brett).join(',');
    const erster = letzterStand === null;
    if (schluessel !== letzterStand) { figurenAbgleichen(s.brett, erster || s.sofort); letzterStand = schluessel; }
    if (gedreht !== s.ansichtSchwarz) {
      const ziel = s.ansichtSchwarz ? Math.PI : 0;
      if (erster || gedreht === null) { drehBasis = ziel; } else {
        const start = drehBasis;
        anims.push({ t: 0, dauer: .9, schritt: k => { drehBasis = start + (ziel - start) * leicht(k); } });
      }
      winkelZiel = 0; gedreht = s.ansichtSchwarz;
    }
    // Auswahl
    const neueAuswahl = s.auswahl >= 0 ? figuren.find(g => g.userData.sq === s.auswahl) : null;
    if (auswahlFig && auswahlFig !== neueAuswahl && !auswahlFig.userData.bewegt && auswahlFig.parent) {
      const g = auswahlFig, y0 = g.position.y, r0 = g.rotation.y;
      anims.push({ t: 0, dauer: .18, schritt: k => { g.position.y = y0 + (OBEN - y0) * k; g.rotation.y = r0 * (1 - k); } });
    }
    auswahlFig = neueAuswahl || null;
    // Markierungen
    for (const m of markGruppe.children.slice()) { markGruppe.remove(m); m.material.dispose(); }
    const setze = (geo, farbe, opa, sq, opts = {}) => {
      const m = mark(geo, farbe, opa, opts.add); m.position.copy(posVon(sq)).setY(OBEN + .004 + (opts.y || 0));
      m.userData = { puls: !!opts.puls, basis: opa }; markGruppe.add(m);
    };
    if (s.letzt) for (const sq of s.letzt) setze(feldGeo, 0xffd75e, .32, sq);
    if (s.tipp) for (const sq of [s.tipp.von, s.tipp.nach]) setze(feldGeo, 0x5fbf7f, .45, sq, { puls: true, y: .001 });
    if (s.auswahl >= 0) setze(feldGeo, 0x79bcd8, .5, s.auswahl, { y: .002 });
    for (const sq of s.ziele || []) {
      const belegt = s.brett[sq];
      setze(belegt ? ringGeo : punktGeo, belegt ? 0xff8a5c : 0x9fe0ff, belegt ? .8 : .7, sq, { add: true, puls: true, y: .003 });
    }
    schachAn = s.schachFeld >= 0;
    schachMark.visible = schachAn;
    if (schachAn) schachMark.position.copy(posVon(s.schachFeld)).setY(OBEN + .006);
    bitte();
  }

  // ---------- Bedienung: Tippen = Feld wählen, Wischen = Kamera drehen ----------
  const ray = new THREE.Raycaster(), maus = new THREE.Vector2();
  const ebene = new THREE.Plane(new THREE.Vector3(0, 1, 0), -OBEN);
  function feldBei(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    maus.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1);
    ray.setFromCamera(maus, kamera);
    const treffer = ray.intersectObjects(figuren.map(g => g.userData.mesh), false)[0];
    if (treffer) { const g = figuren.find(f => f.userData.mesh === treffer.object); if (g) return g.userData.sq; }
    const p = ray.ray.intersectPlane(ebene, new THREE.Vector3());
    if (!p) return -1;
    const f = Math.floor(p.x + 4), rang = Math.floor(4 - p.z);
    if (f < 0 || f > 7 || rang < 0 || rang > 7) return -1;
    return rang * 16 + f;
  }
  let druck = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    druck = { x: e.clientX, y: e.clientY, w: winkelZiel, n: neigungZiel, dreht: false, id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch {}
  });
  el.addEventListener('pointermove', e => {
    if (!druck || e.pointerId !== druck.id) return;
    const dx = e.clientX - druck.x, dy = e.clientY - druck.y;
    if (!druck.dreht && Math.hypot(dx, dy) > 10) druck.dreht = true;
    if (druck.dreht) {
      const w = el.clientWidth || 300;
      winkelZiel = Math.max(-1.1, Math.min(1.1, druck.w - dx / w * 2.2));
      neigungZiel = Math.max(.42, Math.min(1.35, druck.n + dy / w * 1.6));
      bitte();
    }
  });
  const los = e => {
    if (!druck || e.pointerId !== druck.id) return;
    const d = druck; druck = null;
    if (!d.dreht && e.type === 'pointerup') { const sq = feldBei(e.clientX, e.clientY); if (sq >= 0) onFeld(sq); }
  };
  el.addEventListener('pointerup', los); el.addEventListener('pointercancel', los);
  el.addEventListener('dblclick', () => { winkelZiel = 0; neigungZiel = NEIGUNG; bitte(); });

  groesse();
  return {
    update,
    ansichtZuruecksetzen() { winkelZiel = 0; neigungZiel = NEIGUNG; bitte(); },
    setAktiv(an) { aktiv = an; if (an) { groesse(); bitte(); } },
    get laeuftAnimation() { return anims.length > 0; },
    bildschirmPos(sq) {   // für Tests: Feldmitte in Bildschirmkoordinaten
      const v = posVon(sq).project(kamera), r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    },
  };
}
