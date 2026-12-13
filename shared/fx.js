// Pixel-Effekte aus pixelfx (MIT, vendor/pixelfx) als Sprites in three.js.
// Jeder Effekt rechnet in sein eigenes kleines Pixelbild, das als Textur (ohne Glättung) auf einem
// Sprite liegt, das immer zur Kamera schaut. Der Fußpunkt des Effekts (meta.origin) sitzt am Objektursprung.
import * as THREE from 'three';
import { createFrame, clearFrame, createFx, composite } from '../vendor/pixelfx/src/core/index.js';
import * as poof from '../vendor/pixelfx/src/fx/spawn/poof.js';
import * as coinDrop from '../vendor/pixelfx/src/fx/spawn/coin-drop.js';
import * as coinCollect from '../vendor/pixelfx/src/fx/ui/coin-collect.js';
import * as confetti from '../vendor/pixelfx/src/fx/ui/confetti.js';
import * as collectBurst from '../vendor/pixelfx/src/fx/pickups/collect-burst.js';
import * as chestOpen from '../vendor/pixelfx/src/fx/pickups/chest-open.js';
import * as coinSpin from '../vendor/pixelfx/src/fx/pickups/coin-spin.js';
import * as lootBeam from '../vendor/pixelfx/src/fx/pickups/loot-beam.js';
import * as dirtExplosion from '../vendor/pixelfx/src/fx/explosions/dirt-explosion.js';
import * as barrelExplosion from '../vendor/pixelfx/src/fx/explosions/barrel-explosion.js';
import * as fireworkBurst from '../vendor/pixelfx/src/fx/explosions/firework-burst.js';
import * as campfire from '../vendor/pixelfx/src/fx/fire/campfire.js';
import * as brazier from '../vendor/pixelfx/src/fx/fire/brazier.js';
import * as torch from '../vendor/pixelfx/src/fx/fire/torch.js';
import * as cannonball from '../vendor/pixelfx/src/fx/projectiles/cannonball.js';
import * as splash from '../vendor/pixelfx/src/fx/water/splash.js';
import * as ripples from '../vendor/pixelfx/src/fx/water/ripples.js';
import * as bird from '../vendor/pixelfx/src/fx/critters/bird.js';
import * as fishSchool from '../vendor/pixelfx/src/fx/critters/fish-school.js';
import * as fireflies from '../vendor/pixelfx/src/fx/weather/fireflies.js';

// px: Weltgröße eines Pixels (1 Einheit ≈ 2 m)
export const PIXEL_FX = {
  poof:            { mod: poof,            name: 'Staubwolke',        px: 0.035 },
  'coin-drop':     { mod: coinDrop,        name: 'Münzregen',         px: 0.035 },
  'coin-collect':  { mod: coinCollect,     name: 'Münzen einsammeln', px: 0.03 },
  confetti:        { mod: confetti,        name: 'Konfetti',          px: 0.035 },
  'collect-burst': { mod: collectBurst,    name: 'Sammel-Funken',     px: 0.03 },
  'chest-open':    { mod: chestOpen,       name: 'Truhe öffnen',      px: 0.03 },
  'coin-spin':     { mod: coinSpin,        name: 'Drehende Münze',    px: 0.03 },
  'loot-beam':     { mod: lootBeam,        name: 'Beute-Lichtstrahl', px: 0.03 },
  'dirt-explosion':{ mod: dirtExplosion,   name: 'Erd-Explosion',     px: 0.035 },
  'barrel-explosion': { mod: barrelExplosion, name: 'Fass-Explosion', px: 0.035 },
  firework:        { mod: fireworkBurst,   name: 'Feuerwerk',         px: 0.05 },
  campfire:        { mod: campfire,        name: 'Lagerfeuer',        px: 0.03 },
  brazier:         { mod: brazier,         name: 'Feuerschale',       px: 0.03 },
  torch:           { mod: torch,           name: 'Fackel (Pixel)',    px: 0.03 },
  cannonball:      { mod: cannonball,      name: 'Kanonenschuss',     px: 0.035 },
  splash:          { mod: splash,          name: 'Wasserplatscher',   px: 0.035 },
  ripples:         { mod: ripples,         name: 'Wellenringe',       px: 0.035 },
  bird:            { mod: bird,            name: 'Möwe (Pixel)',      px: 0.03 },
  'fish-school':   { mod: fishSchool,      name: 'Fischschwarm',      px: 0.035 },
  fireflies:       { mod: fireflies,       name: 'Glühwürmchen',      px: 0.03 },
};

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
