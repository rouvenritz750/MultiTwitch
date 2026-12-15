// Thema „Piraten 2.x“ für den Testraum: alle eigenen Modelle des Survival-Spiels (piraten/models.js).
// Bewusst generisch gehalten, damit Überarbeitungen in piraten/models.js automatisch hier erscheinen:
//  - Rohstoff-Knoten: jede Knotenart aus piraten/data.js (NODES) über createNode(type, seed)
//  - Werkzeuge: jeder Gegenstand mit tool aus ITEMS über handTool(kind)
//  - Dorfbauten: jeder Eintrag aus VILLAGE_MODELS
//  - alle übrigen exportierten create…-Funktionen (Figuren, Gegner, neue Modelle)
// Exponat-IDs (für testraum/aenderungen.js): p2-figur-<name>, p2-werkzeug-<kind>, p2-knoten-<type>, p2-bau-<key>
import * as THREE from 'three';
import * as PM from '../piraten/models.js';
import { NODES, ITEMS, BUILDS } from '../piraten/data.js';
import { rng } from '../shared/kit.js';

// Baut ein Modell; schlägt es fehl, steht ein roter Platzhalter da (der Testraum läuft weiter)
const safe = (name, fn) => () => {
  try { const o = fn(); if (o?.isObject3D) return o; throw new Error('kein 3D-Objekt'); }
  catch (err) {
    console.warn('Testraum: Modell konnte nicht gebaut werden:', name, err);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0xd23a3a })));
    g.children[0].position.y = 0.3;
    return g;
  }
};

const items = [];
const used = new Set(['createNode']);

// Figuren und Gegner
const FIGURES = [
  ['createPlayer', 'spieler', 'Kapitän (Spielfigur)', () => PM.createPlayer()],
  ['createCrab', 'krabbe', 'Riesenkrabbe', () => PM.createCrab(1)],
  ['createSkeleton', 'skelett', 'Skelettpirat', () => PM.createSkeleton(1)],
];
for (const [fn, id, name, make] of FIGURES) {
  if (typeof PM[fn] !== 'function') continue;
  used.add(fn);
  items.push({ id: 'p2-figur-' + id, name, make: safe(name, make) });
}

// Werkzeuge in der Hand (aufrecht, Kopf oben, vergrößert)
if (typeof PM.handTool === 'function') {
  used.add('handTool');
  for (const [kind, it] of Object.entries(ITEMS)) {
    if (!it.tool) continue;
    const name = 'Werkzeug: ' + it.name;
    items.push({ id: 'p2-werkzeug-' + kind, name, zoom: 2.5, make: safe(name, () => {
      const g = new THREE.Group(), t = PM.handTool(kind); t.rotation.x = Math.PI; g.add(t);
      g.userData.name = it.name; return g;
    }) });
  }
}

// Rohstoff-Knoten
for (const [type, n] of Object.entries(NODES)) {
  const name = n.name || type;
  items.push({ id: 'p2-knoten-' + type, name, make: safe(name, () => PM.createNode(type, 3, rng(17))) });
}

// Dorfbauten
const buildName = key => Object.values(BUILDS).find(b => b.model === key)?.name || key;
for (const [key, fn] of Object.entries(PM.VILLAGE_MODELS || {})) {
  used.add(fn.name);
  const name = buildName(key);
  items.push({ id: 'p2-bau-' + key, name, make: safe(name, () => fn()) });
}

// Alles Weitere, was piraten/models.js neu exportiert
for (const [fn, f] of Object.entries(PM)) {
  if (typeof f !== 'function' || used.has(fn) || !/^create/.test(fn)) continue;
  const id = fn.replace(/^create/, '').replace(/[A-Z]/g, (c, i) => (i ? '-' : '') + c.toLowerCase());
  items.push({ id: 'p2-figur-' + id, name: fn.replace(/^create/, ''), make: safe(fn, () => f(1)) });
}

export const PIRATEN_THEME = { key: 'Z', name: 'Piraten 2.x', items };
items.forEach((it, i) => { it.code = 'Z' + (i + 1); it.theme = PIRATEN_THEME.name; });
