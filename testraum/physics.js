// Physik-Spielplatz im Testraum mit Rapier (vendor/rapier, Apache-2.0).
// Kisten, Fässer und Kanonenkugeln werfen, Stapel umstoßen; was ins Wasser fällt, schwimmt.
import * as THREE from 'three';
import { createCrate, createBarrel, mat, W } from '../shared/kit.js';

const GRAVITY = -7;      // 1 Einheit ≈ 2 m, etwas kräftiger für ein knackiges Gefühl
const STEP = 1 / 60;
const MAX_BODIES = 90;

export const THROWABLES = {
  crate:  { name: 'Kiste' },
  barrel: { name: 'Fass' },
  ball:   { name: 'Kanonenkugel' },
};

function centered(obj) {
  // Modell so verschieben, dass die Mitte seines Umrisses im Ursprung liegt
  const holder = new THREE.Group(); holder.add(obj);
  const bb = new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3());
  obj.position.sub(c);
  holder.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { holder, size: bb.getSize(new THREE.Vector3()) };
}

/**
 * scene, scale: Darstellungsmaßstab der Exponate, statics: Liste von Box3 (feste Hindernisse),
 * deck: { w, d, cz }, waterY, playground: { x, z } Mitte der Spielfläche, onSplash/onImpact(pos)
 */
export async function createPhysics({ scene, scale, statics, deck, waterY, playground, onSplash, onImpact }) {
  // eigene Kopie, sonst (z. B. im Artefakt) dieselbe Version vom npm-CDN
  let mod;
  try { mod = await import('../vendor/rapier/rapier.mjs'); }
  catch { mod = await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs'); }
  const RAPIER = mod.default ?? mod;
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });

  // Boden: das Holzdeck
  world.createCollider(RAPIER.ColliderDesc.cuboid(deck.w / 2, 0.5, deck.d / 2).setTranslation(0, -0.5, deck.cz).setFriction(0.8));
  // Sockel und Exponate als feste Kästen
  for (const b of statics) {
    const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    if (s.x < 0.05 || s.y < 0.05 || s.z < 0.05) continue;
    world.createCollider(RAPIER.ColliderDesc.cuboid(s.x / 2, s.y / 2, s.z / 2).setTranslation(c.x, c.y, c.z).setFriction(0.7));
  }

  const bodies = [];
  const ballMat = mat(W.iron, { roughness: 0.4, metalness: 0.6 });

  function make(kind) {
    let model, desc;
    if (kind === 'crate') {
      const m = createCrate(0.4); m.scale.setScalar(scale);
      const { holder, size } = centered(m); model = holder;
      desc = RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setDensity(0.6).setFriction(0.7).setRestitution(0.15);
    } else if (kind === 'barrel') {
      const m = createBarrel(); m.scale.setScalar(scale);
      const { holder, size } = centered(m); model = holder;
      desc = RAPIER.ColliderDesc.cylinder(size.y / 2, Math.max(size.x, size.z) / 2).setDensity(0.5).setFriction(0.6).setRestitution(0.2);
    } else {
      const r = 0.11 * scale;
      model = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), ballMat); model.castShadow = true;
      desc = RAPIER.ColliderDesc.ball(r).setDensity(6).setFriction(0.5).setRestitution(0.25);
    }
    return { model, desc };
  }

  function add(kind, pos, quat, vel) {
    const { model, desc } = make(kind);
    const rb = RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setCcdEnabled(kind === 'ball')
      .setLinearDamping(0.05).setAngularDamping(0.15);
    if (quat) rb.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    const body = world.createRigidBody(rb);
    world.createCollider(desc, body);
    if (vel) body.setLinvel(vel, true);
    model.position.copy(pos); scene.add(model);
    const b = { kind, body, model, prevVel: new THREE.Vector3(vel?.x ?? 0, vel?.y ?? 0, vel?.z ?? 0), wet: false, cool: 0.5 };
    bodies.push(b);
    while (bodies.length > MAX_BODIES) remove(bodies[0]);
    return b;
  }
  function remove(b) {
    world.removeRigidBody(b.body); scene.remove(b.model);
    bodies.splice(bodies.indexOf(b), 1);
  }

  // Stapel zum Umwerfen
  function buildStacks() {
    const crate = make('crate'); const cs = new THREE.Box3().setFromObject(crate.model).getSize(new THREE.Vector3());
    const e = cs.x + 0.02;
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - row; i++)
      add('crate', new THREE.Vector3(playground.x - 5 + (i - (3 - row) / 2) * e, cs.y / 2 + row * (cs.y + 0.01) + 0.01, playground.z));
    const barrel = make('barrel'); const bs = new THREE.Box3().setFromObject(barrel.model).getSize(new THREE.Vector3());
    const be = bs.x + 0.04;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++)
      add('barrel', new THREE.Vector3(playground.x + 4 + (i - (2 - row) / 2) * be, bs.y / 2 + row * (bs.y + 0.02) + 0.01, playground.z - 1));
  }
  buildStacks();

  let acc = 0;
  const tmp = new THREE.Vector3();
  return {
    RAPIER, world,
    get count() { return bodies.length; },
    throwFrom(kind, origin, dir) {
      const pos = origin.clone().addScaledVector(dir, 1.6);
      const speed = kind === 'ball' ? 26 : 15;
      const vel = dir.clone().multiplyScalar(speed); vel.y += 1.5;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3));
      const b = add(kind, pos, q, vel);
      b.body.setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }, true);
    },
    reset() { while (bodies.length) remove(bodies[0]); buildStacks(); },
    update(dt) {
      acc += Math.min(dt, 0.1);
      let steps = 0;
      while (acc >= STEP && steps < 4) {
        // Auftrieb im Wasser: Dinge schwimmen und schaukeln
        for (const b of bodies) {
          const p = b.body.translation();
          if (p.y < waterY + 0.1) {
            const depth = Math.min(1, (waterY + 0.1 - p.y) / 0.5);
            const m = b.body.mass();
            const lift = b.kind === 'ball' ? 0 : -GRAVITY * m * (0.6 + depth * 1.4);
            b.body.resetForces(false);
            b.body.addForce({ x: 0, y: lift, z: 0 }, true);
            b.body.setLinearDamping(2.5); b.body.setAngularDamping(1.5);
          } else if (b.wet) { b.body.resetForces(false); b.body.setLinearDamping(0.05); b.body.setAngularDamping(0.15); }
        }
        world.step(); acc -= STEP; steps++;
      }
      if (steps === 4) acc = 0;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i], p = b.body.translation(), r = b.body.rotation(), v = b.body.linvel();
        b.model.position.set(p.x, p.y, p.z);
        b.model.quaternion.set(r.x, r.y, r.z, r.w);
        if (p.y < -25) { remove(b); continue; }
        tmp.set(v.x, v.y, v.z);
        b.cool -= dt;
        const wet = p.y < waterY + 0.05;
        if (wet && !b.wet && b.prevVel.y < -3) onSplash?.(new THREE.Vector3(p.x, waterY, p.z), b.kind);
        else if (!wet && b.cool <= 0 && b.prevVel.distanceTo(tmp) > (b.kind === 'ball' ? 10 : 8)) {
          b.cool = 0.4; onImpact?.(new THREE.Vector3(p.x, p.y, p.z), b.kind);
        }
        b.wet = wet;
        b.prevVel.copy(tmp);
      }
    },
  };
}
