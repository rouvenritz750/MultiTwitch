// Gegner: Krabben und Skelettpiraten in der Nacht, Landungstrupps der Kronmarine, Verteidigung durch Türme.
import * as THREE from 'three';
import { G } from './ctx.js';
import { createCrab, createSkeleton } from './models.js';
import { createMarine, createNavyCutter } from '../shared/navy.js';
import { effectsFor } from '../shared/anim.js';
import { groundAt, isleAt, isNight, KRON } from './world.js';
import { route } from './sea.js';
import { BUILDS } from './data.js';

export const KINDS = {
  krabbe:  { name: 'Riesenkrabbe', hp: 5, dmg: 5, speed: 2.1, reach: 0.95, cd: 1.3, aggro: 9, drops: { krabbe: [1, 2] }, xp: 6, make: s => createCrab(s) },
  skelett: { name: 'Skelettpirat', hp: 12, dmg: 9, speed: 2.4, reach: 1.05, cd: 1.5, aggro: 13, drops: { gold: [0, 2], eisenerz: [0, 1] }, xp: 12, make: s => createSkeleton(s) },
  marine:  { name: 'Matrose der Kronmarine', hp: 14, dmg: 10, speed: 2.7, reach: 1.1, cd: 1.6, aggro: 9, drops: { gold: [2, 4] }, xp: 15, make: s => createMarine(s * 2 + 1) },
};
export const enemies = [];

export function spawnEnemy(kind, x, z, extra = {}) {
  const K = KINDS[kind], fig = K.make(enemies.length + Math.floor(Math.random() * 99));
  fig.position.set(x, groundAt(x, z), z);
  G.scene.add(fig);
  const e = { kind, K, fig, hp: K.hp, pos: fig.position, yaw: Math.random() * 6.28, cd: 0, state: 'wander', wander: null, dead: 0, rise: kind === 'skelett' ? 1 : 0, ...extra };
  if (e.rise) fig.position.y -= 1;
  enemies.push(e);
  return e;
}
function removeEnemy(e) { G.scene.remove(e.fig); enemies.splice(enemies.indexOf(e), 1); }

// Schaden an einem Gegner (vom Spieler oder von Türmen)
export function damageEnemy(e, dmg, from) {
  if (e.dead) return;
  e.hp -= dmg;
  e.fig.userData.hit?.();
  if (from) { const d = e.pos.clone().sub(from).setY(0).normalize(); e.knock = d.multiplyScalar(3.5); }
  effectsFor(e.fig)?.spark(e.pos.clone().setY(e.pos.y + 0.6), 0.8, e.kind === 'skelett' ? 0xe8e0c8 : 0xffd27a);
  G.float(`−${Math.round(dmg)}`, e.pos.clone().setY(e.pos.y + 1.2));
  if (e.hp <= 0) {
    e.dead = 0.001; e.fig.userData.die?.();
    const drops = {};
    for (const [k, [a, b]] of Object.entries(e.K.drops)) { let v = a + Math.floor(Math.random() * (b - a + 1)); if (k === 'gold' && e.kind === 'marine' && G.has('m4')) v *= 2; if (v > 0) drops[k] = v; }
    G.give(drops, e.pos.clone().setY(e.pos.y + 1));
    G.gainXp(e.K.xp, e.pos);
    G.state.stats.kills = (G.state.stats.kills || 0) + 1;
    if (e.kind === 'skelett') effectsFor(e.fig)?.puff(e.pos.clone().setY(e.pos.y + 0.4), 1, { n: 4, color: 0xd8d0b8 });
  }
}

// Gegner vor dem Spieler (für Angriffe)
export function enemyInFront(pos, yaw, range = 1.9) {
  let best = null, bd = 1e9;
  for (const e of enemies) {
    if (e.dead || e.rise > 0.5) continue;
    const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
    if (d > range + 0.3) continue;
    const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(-dz, dx) - yaw), Math.cos(Math.atan2(-dz, dx) - yaw)));
    if (d < 0.9 || ang < 1.2) { const s = d + ang; if (s < bd) { bd = s; best = e; } }
  }
  return best;
}

const tmp = new THREE.Vector3();
function moveToward(e, tx, tz, speed, dt) {
  const dx = tx - e.pos.x, dz = tz - e.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return d;
  const step = Math.min(d, speed * dt), nx = e.pos.x + dx / d * step, nz = e.pos.z + dz / d * step;
  const h = groundAt(nx, nz);
  if (h > -0.6 || e.kind === 'krabbe' && h > -1.2) { e.pos.x = nx; e.pos.z = nz; }
  e.yaw = Math.atan2(-dz, dx);
  return d;
}

export function updateEnemies(dt, t) {
  const P = G.player, alive = !P.dead && !P.sailing;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i], K = e.K, ud = e.fig.userData;
    if (e.dead) {
      e.dead += dt; ud.update?.(t);
      if (e.dead > 1.6) { e.fig.position.y -= dt * 0.6; }
      if (e.dead > 3) removeEnemy(e);
      continue;
    }
    // Skelette steigen aus dem Sand
    if (e.rise > 0) { e.rise = Math.max(0, e.rise - dt * 0.8); e.pos.y = groundAt(e.pos.x, e.pos.z) - e.rise; if (Math.random() < dt * 8) effectsFor(e.fig)?.puff(e.pos.clone().setY(groundAt(e.pos.x, e.pos.z) + 0.1), 0.5, { n: 1, color: 0xc9b48a }); ud.idle?.(t); continue; }
    // bei Tagesanbruch zerfallen die Nachtgegner bzw. ziehen sich zurück
    if (e.kind !== 'marine' && !isNight() && !e.fleeing) { e.fleeing = true; if (e.kind === 'skelett') { e.dead = 0.001; ud.die?.(); effectsFor(e.fig)?.puff(e.pos.clone().setY(e.pos.y + 0.5), 1.2, { n: 6, color: 0xd8d0b8 }); continue; } }
    e.cd = Math.max(0, e.cd - dt);
    if (e.knock) { e.pos.x += e.knock.x * dt; e.pos.z += e.knock.z * dt; e.knock.multiplyScalar(Math.exp(-dt * 8)); if (e.knock.lengthSq() < 0.01) e.knock = null; }
    const pd = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z);
    let moving = false;
    if (e.fleeing) {
      // Krabben laufen zurück ins Meer und verschwinden
      const info = G.isles[isleAt(e.pos.x, e.pos.z)] || G.isles[0];
      tmp.set(e.pos.x - info.center.x, 0, e.pos.z - info.center.z).normalize();
      moveToward(e, e.pos.x + tmp.x * 5, e.pos.z + tmp.z * 5, K.speed * 0.6, dt); moving = true;
      if (groundAt(e.pos.x, e.pos.z) < -0.5 || pd > 60) { removeEnemy(e); continue; }
    } else if (alive && pd < K.aggro && Math.abs(P.pos.y - e.pos.y) < 3) {
      // angreifen
      if (pd > K.reach) { moveToward(e, P.pos.x, P.pos.z, K.speed, dt); moving = true; }
      else {
        e.yaw = Math.atan2(-(P.pos.z - e.pos.z), P.pos.x - e.pos.x);
        if (e.cd <= 0) {
          e.cd = K.cd;
          const hit = () => { if (!e.dead && Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z) < K.reach + 0.6) G.hurtPlayer(K.dmg * G.diff().dmg, e.pos); };
          if (e.kind === 'krabbe') { ud.attack(); setTimeout(hit, 250); } else ud.attack?.(hit);
        }
      }
    } else if (e.kind === 'marine') {
      moving = marineStep(e, dt);
    } else {
      // umherstreifen
      if (!e.wander || Math.hypot(e.wander.x - e.pos.x, e.wander.z - e.pos.z) < 0.5 || Math.random() < dt * 0.1) {
        const a = Math.random() * 6.28, r = 3 + Math.random() * 6;
        e.wander = { x: e.pos.x + Math.cos(a) * r, z: e.pos.z + Math.sin(a) * r, pause: Math.random() * 3 };
      }
      if (e.wander.pause > 0) e.wander.pause -= dt;
      else { moveToward(e, e.wander.x, e.wander.z, K.speed * 0.4, dt); moving = true; }
      if (pd > 70) { removeEnemy(e); continue; }
    }
    e.pos.y = Math.max(groundAt(e.pos.x, e.pos.z), -0.5);
    // Krabben laufen seitwärts
    const turn = e.kind === 'krabbe' ? e.yaw + Math.PI / 2 : e.yaw;
    let d = turn - e.fig.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    e.fig.rotation.y += d * Math.min(1, dt * 10);
    if (moving) ud.walk?.(t * (e.kind === 'marine' ? 1.1 : 1)); else ud.idle?.(t);
    if (e.kind === 'krabbe') ud.update(t);
  }
}

/* ---------- Nachtgegner ---------- */

let spawnT = 0;
export function nightSpawner(dt) {
  const D = G.diff(), P = G.player;
  if (!D.mobs || !isNight() || P.dead || P.sailing || (spawnT += dt) < 3.5) return;
  spawnT = 0;
  const near = enemies.filter(e => e.kind !== 'marine' && !e.dead && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 45).length;
  if (near >= D.mobs) return;
  const isl = isleAt(P.pos.x, P.pos.z); if (isl < 0 || isl === KRON.id) return;
  for (let k = 0; k < 20; k++) {
    const a = Math.random() * 6.28, r = 16 + Math.random() * 14, x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
    const h = groundAt(x, z);
    if (isleAt(x, z) !== isl || h < 0.05) continue;
    // Licht hält sie fern: nicht nah an Feuern und am Lager
    if (G.lightSources().some(s => !s.player && s.p.distanceTo(tmp.set(x, s.p.y, z)) < 10)) continue;
    const kind = h < 1.0 ? 'krabbe' : Math.random() < 0.7 ? 'skelett' : 'krabbe';
    spawnEnemy(kind, x, z);
    return;
  }
}

/* ---------- Kronmarine: Überfälle aufs Dorf ---------- */

let raid = null;
export const raidActive = () => !!raid;
export function raidUpdate(dt, t) {
  const D = G.diff(), S = G.state;
  if (!D.raids) return;
  S.raid ||= { next: S.time + D.first, n: 0 };
  if (!raid) {
    if (S.time < S.raid.next) return;
    // nur angreifen, wenn ein Dorf da ist und der Spieler zuhause ist
    if (G.player.isl !== 0 || G.player.sailing || G.population() < 2) { S.raid.next = S.time + 60; return; }
    startRaid();
    return;
  }
  // Kutter segelt heran, setzt Matrosen ab, wartet und fährt wieder
  const r = raid;
  if (r.phase === 'in' || r.phase === 'out') {
    const done = sailStep(r, dt);
    r.ship.userData.update?.(t);
    if (done && r.phase === 'in') {
      r.phase = 'land';
      const land = G.isles[0].dock.clone().addScaledVector(G.isles[0].dir, -2);
      for (let i = 0; i < r.n; i++) spawnEnemy('marine', land.x + (Math.random() - 0.5) * 3, land.z - Math.random() * 2, { raid: r, goal: 'lager' });
      G.msg('Die Matrosen der Kronmarine gehen an Land! Verteidige das Dorflager!', 4000);
    } else if (done && r.phase === 'out') { G.scene.remove(r.w); raid = null; }
  } else {
    r.ship.userData.update?.(t);
    const left = enemies.filter(e => e.raid === r && !e.dead);
    if (!left.length) {
      if (!r.plundered) { G.msg('Überfall abgewehrt! Die Kronmarine zieht ab.', 3500); G.gainXp(25 + r.n * 5, G.player.pos); }
      r.phase = 'out'; r.pts = route(r.w.position.clone(), r.from.clone(), [0, KRON.id]); r.seg = 0; r.u = 0;
    }
  }
}
function startRaid() {
  const S = G.state, D = G.diff();
  S.raid.n++; S.raid.next = S.time + D.every;
  const home = G.isles[0], kron = G.isles[KRON.id];
  const from = kron.center.clone().add(home.center.clone().sub(kron.center).setLength(kron.R + 10)).setY(0.1);
  const to = home.dock.clone().addScaledVector(home.dir, 9).setY(0.1);
  const ship = createNavyCutter(), w = new THREE.Group(); w.add(ship); G.scene.add(w); w.position.copy(from);
  const n = Math.min(8, Math.round((1 + S.raid.n) * (D.dmg >= 1 ? 1.2 : 0.8)));
  raid = { ship, w, from, pts: route(from, to, [0, KRON.id]), seg: 0, u: 0, phase: 'in', n, plundered: false };
  G.msg('⚓ Ein Kutter der Kronmarine hält auf den Hafen zu!', 4500);
}
function sailStep(r, dt) {
  const a = r.pts[r.seg], b = r.pts[r.seg + 1];
  if (!b) return true;
  const len = a.distanceTo(b) || 0.01;
  r.u += dt * 14 / len;
  if (r.u >= 1) { r.seg++; r.u = 0; return !r.pts[r.seg + 1]; }
  r.w.position.lerpVectors(a, b, r.u);
  const want = Math.atan2(-(b.z - a.z), b.x - a.x);
  let d = want - r.w.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  r.w.rotation.y += d * Math.min(1, dt * 2);
  return false;
}
// Matrose ohne Spieler in der Nähe: zum Lager, plündern, zurück zum Boot
function marineStep(e, dt) {
  const lager = G.lagerPos();
  if (e.goal === 'lager') {
    const d = moveToward(e, lager.x, lager.z, e.K.speed * 0.8, dt);
    if (d < 2.2) { e.goal = 'plunder'; e.plunderT = 6; G.msg('Die Marine plündert das Dorflager!', 2500); }
    return true;
  }
  if (e.goal === 'plunder') {
    e.plunderT -= dt;
    if (e.plunderT <= 0) {
      const lost = G.plunder(0.12);
      e.raid.plundered = true;
      if (lost) G.msg(`Geplündert: ${lost}`, 3000);
      e.goal = 'boat';
    }
    return false;
  }
  if (e.goal === 'boat') {
    const land = G.isles[0].dock;
    const d = moveToward(e, land.x, land.z, e.K.speed, dt);
    if (d < 1.5) { e.dead = 2.9; e.fig.visible = false; }
    return true;
  }
  return false;
}

/* ---------- Türme und Forts ---------- */

const shots = [];
export function towersUpdate(dt) {
  const fast = G.has('k4') ? 2 : 1;
  for (const b of G.state.buildings) {
    const g = BUILDS[b.type].guard; if (!g) continue;
    const o = G.buildingObj(b.id); if (!o) continue;
    o.cd = (o.cd || 0) - dt * fast;
    if (o.cd > 0) continue;
    const c = o.group.position;
    let best = null, bd = g[0];
    for (const e of enemies) { if (e.dead || e.rise > 0.5) continue; const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z); if (d < bd) { bd = d; best = e; } }
    if (!best) continue;
    o.cd = g[2];
    const from = c.clone().setY(o.top - 0.4), to = best.pos.clone().setY(best.pos.y + 0.5), T = 0.25 + bd / 40;
    const fx = effectsFor(o.group);
    fx?.muzzle(from, to.clone().sub(from).normalize(), 0.6);
    const vel = to.clone().sub(from).divideScalar(T); vel.y += 9.8 * T / 2;
    fx?.lob('ball', from, vel, { life: T, size: b.type === 'fort' ? 0.3 : 0.18 });
    shots.push({ t: T, e: best, dmg: g[1], at: to });
  }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.t -= dt;
    if (s.t > 0) continue;
    shots.splice(i, 1);
    effectsFor(G.scene.children[0])?.dirt(s.at, 0.5);
    if (!s.e.dead && s.e.pos.distanceTo(s.at) < 2) damageEnemy(s.e, s.dmg, s.at.clone().setY(s.e.pos.y));
  }
}
