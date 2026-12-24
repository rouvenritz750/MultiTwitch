// Grenzwacht – einfache Platzhalter für Verteidiger, Gegner und Umgebung (gleiche Schnittstellen wie im Vertrag).
// Werden genutzt, solange verteidiger.js / gegner.js / umgebung.js fehlen oder Fehler werfen.
import * as THREE from 'three';
import { WEG, WEG_BREITE, PLAETZE, TOR, EINGANG, FELD } from './karte.js';

const cache = new Map();
function m(farbe, extra = {}) {
  const k = farbe + JSON.stringify(extra);
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color: farbe, flatShading: true, roughness: 0.8, ...extra }));
  return cache.get(k);
}
function teil(geo, farbe, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, typeof farbe === 'number' ? m(farbe) : farbe);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  return o;
}
const weich = (a, b, k) => a + (b - a) * k;
function winkelWeich(a, b, k) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}

/* ---------------- Verteidiger ---------------- */

export const SCHUETZEN = [
  { id: 'mensch1', volk: 'mensch', stufe: 1, name: 'Bauernschütze' },
  { id: 'mensch2', volk: 'mensch', stufe: 2, name: 'Grenzbogner' },
  { id: 'mensch3', volk: 'mensch', stufe: 3, name: 'Wachhauptmann' },
  { id: 'zwerg1', volk: 'zwerg', stufe: 1, name: 'Bergschütze' },
  { id: 'zwerg2', volk: 'zwerg', stufe: 2, name: 'Bolzenmeister' },
  { id: 'zwerg3', volk: 'zwerg', stufe: 3, name: 'Runen-Armbruster' },
  { id: 'elb1', volk: 'elb', stufe: 1, name: 'Waldläufer' },
  { id: 'elb2', volk: 'elb', stufe: 2, name: 'Mondbogner' },
  { id: 'elb3', volk: 'elb', stufe: 3, name: 'Sternenschütze' },
];

const VOLK_FARBE = {
  mensch: { koerper: 0x6b4a2e, akzent: [0x8a6a44, 0x3e5f8a, 0xa8322c], hoehe: 0.9, breite: 0.17 },
  zwerg: { koerper: 0x7a3e22, akzent: [0x8f8a80, 0xb0aa9c, 0xe8b83a], hoehe: 0.68, breite: 0.22 },
  elb: { koerper: 0x4f6e4a, akzent: [0xc9d6c0, 0xd7e3f0, 0xf0e2a0], hoehe: 1.0, breite: 0.14 },
};

export function erzeugeSchuetze(id) {
  const info = SCHUETZEN.find(s => s.id === id) || SCHUETZEN[0];
  const f = VOLK_FARBE[info.volk];
  const gruppe = new THREE.Group();
  const koerper = new THREE.Group(); gruppe.add(koerper);
  const h = f.hoehe, b = f.breite;
  const rumpf = teil(new THREE.CapsuleGeometry(b, h * 0.45, 3, 8), f.koerper, 0, h * 0.42, 0);
  koerper.add(rumpf);
  const umhang = teil(new THREE.ConeGeometry(b * 1.35, h * 0.55, 8, 1, true), f.akzent[info.stufe - 1], 0, h * 0.42, -0.02);
  koerper.add(umhang);
  const kopf = teil(new THREE.SphereGeometry(b * 0.85, 10, 8), info.volk === 'zwerg' ? 0xd99a6c : 0xe0b48a, 0, h * 0.85, 0);
  koerper.add(kopf);
  if (info.volk === 'zwerg') koerper.add(teil(new THREE.ConeGeometry(b * 0.8, h * 0.3, 6), 0x9a5a2a, 0, h * 0.66, b * 0.55));
  if (info.stufe >= 2) koerper.add(teil(new THREE.SphereGeometry(b * 0.9, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), info.volk === 'elb' ? 0xe8e0b0 : 0x8f8a80, 0, h * 0.88, 0));
  // Bogen bzw. Armbrust vorne
  const waffe = new THREE.Group(); waffe.position.set(0.05, h * 0.58, 0.2); koerper.add(waffe);
  if (info.volk === 'zwerg') {
    waffe.add(teil(new THREE.BoxGeometry(0.05, 0.05, 0.32), 0x5a3a20, 0, 0, 0.05));
    waffe.add(teil(new THREE.BoxGeometry(0.32, 0.03, 0.04), 0x444444, 0, 0, 0.18));
  } else {
    const bogen = teil(new THREE.TorusGeometry(h * 0.32, 0.018, 4, 12, Math.PI), info.volk === 'elb' ? 0xe8dcb0 : 0x6b4a2e);
    bogen.rotation.set(0, Math.PI / 2, Math.PI / 2);
    waffe.add(bogen);
  }
  const bogenspitze = new THREE.Object3D(); bogenspitze.position.set(0, 0, 0.3); waffe.add(bogenspitze);

  let winkel = 0;
  return {
    gruppe, bogenspitze,
    update(dt, z = {}) {
      const ziel = typeof z.zielWinkel === 'number' ? z.zielWinkel : winkel;
      winkel = winkelWeich(winkel, ziel, Math.min(1, dt * 8));
      gruppe.rotation.y = winkel;
      const p = z.modus === 'schiessen' ? (z.fortschritt || 0) : 0;
      const zug = p < 0.7 ? p / 0.7 : 1 - (p - 0.7) / 0.3;
      koerper.rotation.x = -0.12 * zug;
      waffe.position.z = 0.2 - zug * 0.06;
      if (z.modus === 'ruhe') koerper.position.y = Math.sin(performance.now() / 600) * 0.01;
    },
  };
}

export function erzeugeTurm(volk, stufe) {
  const g = new THREE.Group();
  let hoehe;
  if (volk === 'zwerg') {
    hoehe = 1.1 + stufe * 0.15;
    g.add(teil(new THREE.CylinderGeometry(0.7, 0.85, hoehe, 6), 0x8f8a80, 0, hoehe / 2, 0));
    g.add(teil(new THREE.CylinderGeometry(0.82, 0.82, 0.14, 6), 0x6e6a63, 0, hoehe - 0.07, 0));
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      g.add(teil(new THREE.BoxGeometry(0.22, 0.2, 0.22), 0x6e6a63, Math.sin(a) * 0.72, hoehe + 0.1, Math.cos(a) * 0.72));
    }
    if (stufe >= 2) g.add(teil(new THREE.BoxGeometry(0.3, 0.3, 0.05), 0xe8b83a, 0, hoehe * 0.6, 0.8));
    if (stufe >= 3) g.add(teil(new THREE.TorusGeometry(0.78, 0.04, 4, 6), 0xe8b83a, 0, hoehe * 0.35, 0)).rotation.x = Math.PI / 2;
  } else if (volk === 'elb') {
    hoehe = 2.0 + stufe * 0.25;
    g.add(teil(new THREE.CylinderGeometry(0.22, 0.4, hoehe, 8), 0xe6e2d6, 0, hoehe / 2, 0));
    g.add(teil(new THREE.CylinderGeometry(0.7, 0.35, 0.18, 8), 0xd7e3f0, 0, hoehe - 0.09, 0));
    for (let i = 0; i < stufe + 1; i++) {
      const a = i / (stufe + 1) * Math.PI * 2;
      const r = teil(new THREE.ConeGeometry(0.06, hoehe * 0.7, 5), 0xc9d6c0, Math.sin(a) * 0.4, hoehe * 0.35, Math.cos(a) * 0.4);
      r.rotation.z = Math.sin(a) * 0.15; r.rotation.x = -Math.cos(a) * 0.15; g.add(r);
    }
    if (stufe >= 2) g.add(teil(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, emissive: 0x6fb8ff, emissiveIntensity: 1.4 }), 0, hoehe * 0.55, 0.3));
  } else {
    hoehe = 1.3 + stufe * 0.2;
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]])
      g.add(teil(new THREE.BoxGeometry(0.14, hoehe, 0.14), 0x6b4a2e, x, hoehe / 2, z));
    g.add(teil(new THREE.BoxGeometry(1.15, 0.12, 1.15), 0x8a6a44, 0, hoehe - 0.06, 0));
    if (stufe >= 2) for (const [x, z, w, d] of [[0, 0.55, 1.1, 0.06], [0, -0.55, 1.1, 0.06], [0.55, 0, 0.06, 1.1], [-0.55, 0, 0.06, 1.1]])
      g.add(teil(new THREE.BoxGeometry(w, 0.25, d), 0x7a5230, x, hoehe + 0.12, z));
    if (stufe >= 3) g.add(teil(new THREE.BoxGeometry(0.03, 0.4, 0.25), 0xa8322c, 0.6, hoehe + 0.3, 0.6));
    const kreuz = teil(new THREE.BoxGeometry(1.1, 0.08, 0.08), 0x5a3a20, 0, hoehe * 0.45, 0.46); kreuz.rotation.z = 0.7; g.add(kreuz);
  }
  g.userData.hoehe = hoehe;
  return g;
}

const pfeilGeo = new Map();
export function erzeugePfeil(volk) {
  const g = new THREE.Group();
  const lang = volk === 'zwerg' ? 0.32 : 0.45;
  const schaft = teil(new THREE.CylinderGeometry(0.012, 0.012, lang, 4), volk === 'elb' ? 0xe8dcb0 : 0x7a5230, 0, 0, 0);
  schaft.rotation.x = Math.PI / 2; g.add(schaft);
  const spitze = teil(new THREE.ConeGeometry(0.03, 0.08, 4), volk === 'elb' ? 0xbfe8ff : 0x555555, 0, 0, lang / 2 + 0.03);
  spitze.rotation.x = Math.PI / 2; g.add(spitze);
  const feder = teil(new THREE.BoxGeometry(0.06, 0.005, 0.08), volk === 'zwerg' ? 0x333333 : 0xeeeeee, 0, 0, -lang / 2 + 0.04);
  g.add(feder);
  g.traverse(o => { o.castShadow = false; });
  void pfeilGeo;
  return g;
}

/* ---------------- Gegner ---------------- */

export const GEGNER = [
  { id: 'ork_spaeher', art: 'ork', name: 'Ork-Späher', leben: 1, tempo: 1.5, gold: 1, groesse: 0.8 },
  { id: 'ork_krieger', art: 'ork', name: 'Ork-Krieger', leben: 2.2, tempo: 1.15, gold: 2, groesse: 0.9 },
  { id: 'ork_schild', art: 'ork', name: 'Schildork', leben: 4.5, tempo: 0.95, gold: 3, groesse: 0.92 },
  { id: 'ork_hauptmann', art: 'ork', name: 'Ork-Hauptmann', leben: 9, tempo: 1.05, gold: 6, groesse: 1.0 },
  { id: 'troll_hoehle', art: 'troll', name: 'Höhlentroll', leben: 14, tempo: 0.8, gold: 8, groesse: 1.8 },
  { id: 'troll_stein', art: 'troll', name: 'Steintroll', leben: 24, tempo: 0.7, gold: 12, groesse: 2.1 },
  { id: 'troll_panzer', art: 'troll', name: 'Panzertroll', leben: 40, tempo: 0.65, gold: 18, groesse: 2.3 },
  { id: 'troll_haeuptling', art: 'troll', name: 'Troll-Häuptling', leben: 160, tempo: 0.55, gold: 100, groesse: 2.6, boss: true },
];

const GEGNER_FARBE = {
  ork_spaeher: [0x6f7f3a, 0x4a3520], ork_krieger: [0x5d6e33, 0x3a3a3a], ork_schild: [0x5a6a30, 0x6a5040],
  ork_hauptmann: [0x4e5e2a, 0x8a2a20], troll_hoehle: [0x7d7a6a, 0x5a4a38], troll_stein: [0x8a8a86, 0x6e6a63],
  troll_panzer: [0x6d6e64, 0x3a3a40], troll_haeuptling: [0x6a675a, 0x9a2a1a],
};

// Vorlagen je Gegnerart werden einmal gebaut und dann geklont (Geometrien/Materialien geteilt).
const vorlagen = new Map();
export function erzeugeGegner(id) {
  const info = GEGNER.find(g => g.id === id) || GEGNER[0];
  if (!vorlagen.has(info.id)) vorlagen.set(info.id, baueGegner(info));
  const gruppe = vorlagen.get(info.id).clone(true);
  const koerper = gruppe.getObjectByName('koerper'), beinL = gruppe.getObjectByName('beinL'), beinR = gruppe.getObjectByName('beinR');
  const h = info.groesse, troll = info.art === 'troll';
  let phase = Math.random() * 6, sterbeZeit = 0, jubel = 0;
  return {
    gruppe, hoehe: h * 1.05,
    update(dt, z = {}) {
      const modus = z.modus || 'laufen';
      if (modus === 'sterben') {
        sterbeZeit += dt;
        koerper.rotation.x = weich(koerper.rotation.x, -Math.PI / 2, Math.min(1, dt * 6));
        koerper.position.y = weich(koerper.position.y, -h * 0.3, Math.min(1, dt * 4));
        if (sterbeZeit > 0.9) gruppe.position.y -= dt * 0.6;
        return sterbeZeit > 1.6;
      }
      if (modus === 'jubeln') {
        jubel += dt; koerper.position.y = Math.abs(Math.sin(jubel * 8)) * h * 0.12; return false;
      }
      phase += dt * (z.tempo || 1) * (troll ? 4 : 7);
      beinL.rotation.x = Math.sin(phase) * 0.6; beinR.rotation.x = -Math.sin(phase) * 0.6;
      koerper.position.y = Math.abs(Math.cos(phase)) * h * 0.03;
      koerper.rotation.x = modus === 'treffer' ? -0.25 : weich(koerper.rotation.x, 0.06, Math.min(1, dt * 8));
      koerper.rotation.z = Math.sin(phase) * 0.05;
      return false;
    },
  };
}

function baueGegner(info) {
  const [haut, kleidung] = GEGNER_FARBE[info.id] || GEGNER_FARBE.ork_spaeher;
  const h = info.groesse, troll = info.art === 'troll';
  const gruppe = new THREE.Group();
  const koerper = new THREE.Group(); gruppe.add(koerper);
  const r = troll ? h * 0.2 : h * 0.15;
  const beinL = teil(new THREE.CylinderGeometry(r * 0.35, r * 0.3, h * 0.35, 5), kleidung, -r * 0.5, h * 0.175, 0);
  const beinR = beinL.clone(); beinR.position.x = r * 0.5;
  gruppe.add(beinL, beinR);
  koerper.add(teil(new THREE.CapsuleGeometry(r, h * 0.3, 3, 8), haut, 0, h * 0.58, 0));
  koerper.add(teil(new THREE.CylinderGeometry(r * 1.05, r * 1.1, h * 0.2, 8), kleidung, 0, h * 0.45, 0));
  const kopf = teil(new THREE.SphereGeometry(r * 0.7, 8, 6), haut, 0, h * 0.9, r * (troll ? 0.4 : 0.15));
  koerper.add(kopf);
  if (!troll) { // spitze Ohren
    for (const s of [-1, 1]) { const o = teil(new THREE.ConeGeometry(r * 0.15, r * 0.6, 4), haut, s * r * 0.7, h * 0.92, r * 0.1); o.rotation.z = -s * 1.2; koerper.add(o); }
  }
  if (info.id === 'ork_schild') koerper.add(teil(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.05, 8), 0x5a4030, -r * 0.6, h * 0.55, r * 1.1)).rotation.x = Math.PI / 2;
  if (troll) koerper.add(teil(new THREE.CylinderGeometry(r * 0.25, r * 0.45, h * 0.6, 6), 0x5a4030, r * 1.3, h * 0.45, r * 0.6));
  else koerper.add(teil(new THREE.BoxGeometry(0.03, 0.04, h * 0.4), 0x9a9a9a, r * 1.2, h * 0.5, r * 0.8));
  if (info.boss) for (const s of [-1, 1]) { const horn = teil(new THREE.ConeGeometry(r * 0.15, r * 0.9, 5), 0xe8dcc0, s * r * 0.5, h * 1.02, r * 0.4); horn.rotation.z = -s * 0.5; koerper.add(horn); }
  if (info.id === 'troll_panzer' || info.id === 'ork_hauptmann') koerper.add(teil(new THREE.SphereGeometry(r * 1.15, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x55555a, 0, h * 0.68, 0));

  koerper.name = 'koerper'; beinL.name = 'beinL'; beinR.name = 'beinR';
  return gruppe;
}

/* ---------------- Umgebung ---------------- */

export function erzeugeUmgebung(renderer) {
  const szene = new THREE.Scene();
  szene.background = new THREE.Color(0x8fa3b0);
  szene.fog = new THREE.Fog(0x8fa3b0, 40, 90);
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; }

  szene.add(new THREE.HemisphereLight(0xcfe0ff, 0x4a5a30, 1.2));
  const sonne = new THREE.DirectionalLight(0xfff0d0, 2.2);
  sonne.position.set(-14, 26, 12); sonne.target.position.set(0, 0, -6);
  sonne.castShadow = true; sonne.shadow.mapSize.set(2048, 2048);
  Object.assign(sonne.shadow.camera, { left: -18, right: 18, top: 26, bottom: -26, near: 1, far: 80 });
  sonne.shadow.bias = -0.0005; sonne.shadow.normalBias = 0.03;
  szene.add(sonne, sonne.target);

  const breite = FELD.maxX - FELD.minX + 30, tiefe = FELD.maxZ - FELD.minZ + 30;
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(breite, tiefe), m(0x5d7a3a));
  boden.rotation.x = -Math.PI / 2; boden.position.set(0, 0, (FELD.minZ + FELD.maxZ) / 2); boden.receiveShadow = true;
  szene.add(boden);

  // Weg als Band entlang der Kurve
  const kurve = new THREE.CatmullRomCurve3(WEG.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = 200, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = kurve.getPointAt(u), t = kurve.getTangentAt(u);
    const nx = -t.z, nz = t.x, l = Math.hypot(nx, nz) || 1, hb = WEG_BREITE / 2;
    pos.push(p.x + nx / l * hb, 0.02, p.z + nz / l * hb, p.x - nx / l * hb, 0.02, p.z - nz / l * hb);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const wegGeo = new THREE.BufferGeometry();
  wegGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wegGeo.setIndex(idx); wegGeo.computeVertexNormals();
  const weg = new THREE.Mesh(wegGeo, m(0xa08a62)); weg.receiveShadow = true;
  szene.add(weg);

  for (const [x, z] of PLAETZE) szene.add(teil(new THREE.CylinderGeometry(1.1, 1.2, 0.08, 8), 0x8f8a80, x, 0.04, z));

  // Burgtor
  const tor = new THREE.Group(); tor.position.set(TOR.x, 0, TOR.z); tor.rotation.y = TOR.richtung;
  for (const s of [-1, 1]) {
    tor.add(teil(new THREE.BoxGeometry(1.2, 3.2, 1.2), 0x8f8a80, s * 1.6, 1.6, 0));
    tor.add(teil(new THREE.BoxGeometry(5, 2.2, 0.8), 0x7d786e, s * 4.6, 1.1, 0.2));
  }
  tor.add(teil(new THREE.BoxGeometry(2.2, 0.8, 1.0), 0x8f8a80, 0, 2.6, 0));
  tor.add(teil(new THREE.BoxGeometry(2.0, 2.2, 0.15), 0x5a3a20, 0, 1.1, 0.1));
  szene.add(tor);

  // Höhle am Eingang
  const hoehle = teil(new THREE.SphereGeometry(3, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x5a5550, EINGANG.x, 0, EINGANG.z - 1.5);
  szene.add(hoehle, teil(new THREE.CircleGeometry(1.4, 10), 0x111111, EINGANG.x, 1.1, EINGANG.z + 1.3));

  // ein paar Bäume und Berge
  let s = 7; const zuf = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const stamm = new THREE.CylinderGeometry(0.08, 0.12, 0.6, 5), krone = new THREE.ConeGeometry(0.6, 1.6, 6);
  for (let i = 0; i < 70; i++) {
    const x = FELD.minX + zuf() * (FELD.maxX - FELD.minX), z = FELD.minZ + zuf() * (FELD.maxZ - FELD.minZ);
    const nahWeg = WEG.some(([wx, wz]) => Math.hypot(wx - x, wz - z) < 3) || PLAETZE.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2);
    if (nahWeg) continue;
    const b = new THREE.Group(); b.position.set(x, 0, z); const sk = 0.7 + zuf() * 0.7; b.scale.setScalar(sk);
    b.add(teil(stamm, 0x4a2f1a, 0, 0.3, 0), teil(krone, 0x2f5a2a, 0, 1.3, 0)); szene.add(b);
  }
  for (let i = 0; i < 9; i++) {
    const berg = teil(new THREE.ConeGeometry(6 + zuf() * 5, 8 + zuf() * 8, 6), 0x6e6a63, -22 + i * 5.5, 3, FELD.minZ - 6 - zuf() * 4);
    szene.add(berg);
  }

  return {
    szene,
    update() {},
    bodenHoehe() { return 0; },
    kameraStart: { position: new THREE.Vector3(0, 30, 24), ziel: new THREE.Vector3(0, 0, -4) },
  };
}
