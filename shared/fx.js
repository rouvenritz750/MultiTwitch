// Pixel-Effekte aus pixelfx (MIT, vendor/pixelfx) als Sprites in three.js.
// Jeder Effekt rechnet in sein eigenes kleines Pixelbild, das als Textur (ohne Glättung) auf einem
// Sprite liegt, das immer zur Kamera schaut. Der Fußpunkt des Effekts (meta.origin) sitzt am Objektursprung.
import * as THREE from 'three';
import { createFrame, clearFrame, createFx, composite } from '../vendor/pixelfx/src/core/index.js';
import * as poof from '../vendor/pixelfx/src/fx/spawn/poof.js';
import * as coinDrop from '../vendor/pixelfx/src/fx/spawn/coin-drop.js';
import * as confetti from '../vendor/pixelfx/src/fx/ui/confetti.js';
import * as fireworkBurst from '../vendor/pixelfx/src/fx/explosions/firework-burst.js';

// px: Weltgröße eines Pixels (1 Einheit ≈ 2 m)
// Diese vier nutzt das Spiel; sie sind immer dabei.
export const PIXEL_FX = {
  poof:        { mod: poof,          name: 'Staubwolke', px: 0.035 },
  'coin-drop': { mod: coinDrop,      name: 'Münzregen',  px: 0.035 },
  confetti:    { mod: confetti,      name: 'Konfetti',   px: 0.035 },
  firework:    { mod: fireworkBurst, name: 'Feuerwerk',  px: 0.05 },
};

// Weitere Effekte für den Testraum: werden geladen, wenn die Dateien da sind, sonst still weggelassen.
const EXTRA = {
  'coin-collect':     ['ui/coin-collect', 'Münzen einsammeln', 0.03],
  'collect-burst':    ['pickups/collect-burst', 'Sammel-Funken', 0.03],
  'chest-open':       ['pickups/chest-open', 'Truhe öffnen', 0.03],
  'coin-spin':        ['pickups/coin-spin', 'Drehende Münze', 0.03],
  'loot-beam':        ['pickups/loot-beam', 'Beute-Lichtstrahl', 0.03],
  'dirt-explosion':   ['explosions/dirt-explosion', 'Erd-Explosion', 0.035],
  'barrel-explosion': ['explosions/barrel-explosion', 'Fass-Explosion', 0.035],
  campfire:           ['fire/campfire', 'Lagerfeuer', 0.03],
  brazier:            ['fire/brazier', 'Feuerschale', 0.03],
  torch:              ['fire/torch', 'Fackel (Pixel)', 0.03],
  cannonball:         ['projectiles/cannonball', 'Kanonenschuss', 0.035],
  splash:             ['water/splash', 'Wasserplatscher', 0.035],
  ripples:            ['water/ripples', 'Wellenringe', 0.035],
  bird:               ['critters/bird', 'Möwe (Pixel)', 0.03],
  'fish-school':      ['critters/fish-school', 'Fischschwarm', 0.035],
  fireflies:          ['weather/fireflies', 'Glühwürmchen', 0.03],
};
await Promise.allSettled(Object.entries(EXTRA).map(async ([id, [path, name, px]]) => {
  const mod = await import(`../vendor/pixelfx/src/fx/${path}.js`);
  PIXEL_FX[id] = { mod, name, px };
}));

/**
 * Ein Effekt als three.js-Objekt.
 * opts.repeat: Einmal-Effekte nach einer Pause neu starten (für den Testraum).
 * opts.scale:  Faktor auf die Pixelgröße. opts.fx: Optionen an den Effekt (palette, seed, flip …).
 * Das Objekt hat userData.update(t) wie alle Modelle und userData.done, sobald ein Einmal-Effekt fertig ist.
 */
export function createPixelFx(id, { repeat = false, scale = 1, fx: fxOpts = {}, pickBox = false } = {}) {
  const def = PIXEL_FX[id], meta = def.mod.meta;
  const [W, H] = meta.size, [OX, OY] = meta.origin;
  const frame = createFrame(W, H, -OX, -OY);
  const img = new ImageData(W, H);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const px = def.px * scale;
  sprite.scale.set(W * px, H * px, 1);
  sprite.center.set(OX / W, 1 - OY / H);
  sprite.renderOrder = 5;

  const g = new THREE.Group();
  g.add(sprite);
  g.userData.name = def.name;
  g.userData.noBake = true;
  if (pickBox) {
    // unsichtbarer Kasten: gibt dem Effekt im Testraum eine Größe und macht ihn anklickbar
    const box = new THREE.Mesh(new THREE.BoxGeometry(W * px * 0.8, H * px * 0.9, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    box.position.set((W / 2 - OX) * px, (OY - H / 2) * px, 0);
    g.add(box);
  }

  let seed = fxOpts.seed ?? 1;
  let inst = createFx(def.mod, { ...fxOpts, seed });
  let last = null, acc = 0, wait = 0;
  const step = 1 / (meta.fps || 30);
  const paint = () => {
    clearFrame(frame);
    inst.draw(frame);
    composite(frame, img.data, null);
    ctx.putImageData(img, 0, 0);
    tex.needsUpdate = true;
  };
  paint();
  g.userData.update = t => {
    if (last === null) last = t;
    let dt = Math.min(t - last, 0.1); last = t;
    if (dt <= 0) return;
    if (wait > 0) { wait -= dt; if (wait <= 0) { inst = createFx(def.mod, { ...fxOpts, seed: ++seed }); sprite.visible = true; } return; }
    inst.update(dt);
    acc += dt;
    if (acc >= step) { acc %= step; paint(); }
    if (inst.done()) {
      if (repeat) { wait = 0.8; sprite.visible = false; }
      else { g.userData.done = true; sprite.visible = false; }
    }
  };
  g.userData.duration = meta.duration;
  g.userData.loop = !!meta.loop;
  return g;
}

/** Verwaltet kurze Einmal-Effekte in einer Szene (Spiel: bauen, ernten, abreißen …). */
export function createFxLayer(scene) {
  const live = [];
  return {
    play(id, pos, opts = {}) {
      if (!PIXEL_FX[id]) id = 'poof'; // fehlt die Effektdatei, gibt es eine Staubwolke
      const o = createPixelFx(id, opts);
      o.position.copy(pos);
      scene.add(o); live.push(o);
      return o;
    },
    update(t) {
      for (let i = live.length - 1; i >= 0; i--) {
        const o = live[i]; o.userData.update(t);
        if (o.userData.done) { scene.remove(o); o.children[0].material.map.dispose(); o.children[0].material.dispose(); live.splice(i, 1); }
      }
    },
  };
}
