// Seefahrt: Seewege um die Inseln herum, das eigene Schiff und Fahrten zu anderen Inseln.
import * as THREE from 'three';
import { G } from './ctx.js';
import { createSloop } from '../shared/models-detail.js';
import { groundAt } from './world.js';

// Seeweg von a nach b, der an Inseln (außer denen in skip) vorbeiführt
export function route(a, b, skip = [], depth = 0) {
  // Der Heimathafen liegt tief in einer Bucht: erst aus der Bucht hinaus
  if (skip.includes(0)) {
    const h = G.isles[0], dir = h.dock.clone().sub(h.center).setY(0).normalize(), rest = skip.filter(s => s !== 0);
    const inside = p => Math.hypot(p.x - h.center.x, p.z - h.center.z) < h.R;
    const out = p => p.clone().addScaledVector(dir, h.R + 8 - p.clone().sub(h.center).setY(0).dot(dir)).setY(0.1);
    if (inside(a)) return [a, ...route(out(a), b, rest, depth)];
    if (inside(b)) return [...route(a, out(b), rest, depth), b];
  }
  if (depth < 3) for (const info of G.isles) {
    if (skip.includes(info.def.id)) continue;
    const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(info.center.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    const close = a.clone().addScaledVector(ab, t), dist = Math.hypot(close.x - info.center.x, close.z - info.center.z), R = info.R + 6;
    if (dist < R && t > 0.02 && t < 0.98) {
      let dir = close.clone().sub(info.center).setY(0);
      if (dir.lengthSq() < 1) dir.set(-ab.z, 0, ab.x);
      const wp = info.center.clone().addScaledVector(dir.normalize(), R + 8).setY(0.1);
      return [...route(a, wp, skip, depth + 1), ...route(wp, b, skip, depth + 1).slice(1)];
    }
  }
  return [a, b];
}

// Liegeplatz des Schiffs neben dem Steg einer Insel
export function berthOf(isl) {
  const i = G.isles[isl], side = new THREE.Vector3(-i.dir.z, 0, i.dir.x);
  return i.dock.clone().addScaledVector(i.dir, 5).addScaledVector(side, 2.6).setY(0.1);
}
// Wo man nach der Ankunft an Land steht
export function landingOf(isl) {
  const i = G.isles[isl], p = i.dock.clone();
  for (let k = 0; k < 20; k++) { if (groundAt(p.x, p.z) > 0.5) break; p.addScaledVector(i.dir, -0.6); }
  return p.addScaledVector(i.dir, -1);
}

let ship = null, voyage = null;
export function placeShip() {
  if (!G.state.ship) { if (ship) { G.scene.remove(ship.w); ship = null; } return; }
  if (!ship) { const s = createSloop(), w = new THREE.Group(); w.add(s); G.scene.add(w); ship = { s, w }; }
  const isl = G.state.shipAt ?? 0, p = berthOf(isl), i = G.isles[isl];
  ship.w.position.copy(p); ship.w.rotation.y = Math.atan2(-i.dir.z, i.dir.x) + Math.PI / 2;
}
export const sailing = () => !!voyage;

export function startVoyage(dst) {
  const src = G.state.shipAt ?? 0;
  if (!ship || src === dst) return false;
  const a = berthOf(src), b = berthOf(dst);
  const pts = [ship.w.position.clone(), ...route(a, b, [src, dst]).slice(1)];
  voyage = { dst, pts, seg: 0, u: 0, t: 0 };
  // Spielfigur an Deck
  const P = G.player; P.sailing = true;
  ship.w.add(P.fig); P.fig.position.set(-1.6, 0.6, 0); P.fig.rotation.set(0, 0, 0);
  G.msg(`Leinen los! Kurs auf ${G.isles[dst].def.name}.`, 2500);
  return true;
}
export function updateSea(dt, t) {
  if (!ship) return;
  ship.s.userData.update?.(t);
  if (!voyage) return;
  const v = voyage, a = v.pts[v.seg], b = v.pts[v.seg + 1], speed = G.has('m2') ? 30 : 16;
  v.t += dt;
  G.player.fig.userData.idle?.(t);
  if (b) {
    const len = a.distanceTo(b) || 0.01;
    v.u += dt * speed / len;
    if (v.u >= 1) { v.seg++; v.u = 0; }
    else {
      ship.w.position.lerpVectors(a, b, v.u);
      const want = Math.atan2(-(b.z - a.z), b.x - a.x);
      let d = want - ship.w.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      ship.w.rotation.y += d * Math.min(1, dt * 2.5);
    }
    return;
  }
  // angekommen
  const P = G.player;
  ship.w.remove(P.fig); G.scene.add(P.fig);
  G.state.shipAt = v.dst; voyage = null; P.sailing = false;
  placeShip();
  const land = landingOf(v.dst);
  P.pos.set(land.x, groundAt(land.x, land.z), land.z); P.fig.position.copy(P.pos);
  P.yaw = Math.atan2(G.isles[v.dst].dir.z, -G.isles[v.dst].dir.x);
  G.state.stats.voyages = (G.state.stats.voyages || 0) + 1;
  G.arrived(v.dst);
}
