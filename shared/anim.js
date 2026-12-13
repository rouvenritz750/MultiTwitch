// Animation & Kampfeffekte für alle Modelle (nur three.js, keine weiteren Abhängigkeiten).
//
// 1. Effekt-Pool im Weltraum: Mündungsfeuer, Rauch, Wasserfontänen, Erdbrocken, Funken, Trümmer, Geschosse.
//    effectsFor(obj) liefert den Pool der Szene, in der obj hängt (wird beim ersten Aufruf angelegt und
//    tickt sich selbst über onBeforeRender, braucht also keinen Aufruf aus der Spielschleife).
// 2. rigFigure: Lauf-, Renn-, Leerlauf-, Arbeits-, Angriffs-, Schuss-, Treffer- und Sterbeanimationen für Figuren.
//    API am Figuren-Objekt (userData):
//      walk(t), run(t), idle(t)   – Pose für Zeitpunkt t setzen (das Spiel ruft das je Bild für bewegte Figuren)
//      update(t)                  – eigenständig: Leerlauf bzw. Arbeit; bei auto !== false zusätzlich Vorführ-Angriffe
//      attack(cb), shoot(cb)      – Einmal-Aktion auslösen; cb(weltPos) im Moment des Treffers bzw. Schusses
//      hit(), die(), revive()     – Treffer-Zucken, Sterben (bleibt liegen), wieder aufstehen
//      auto = false               – Spiel steuert: keine selbstständigen Vorführ-Angriffe
// 3. shipMotion: Seegang abhängig von der Fahrt, Rückstoß beim Feuern, Bugwelle und Kielwasser.
// 4. fireFrom(obj, ziel): feuert die passende Kanone/Stückpforte eines Schiffs oder Gebäudes (Mündungsfeuer + Rauch).
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (k, a, b) => smooth((k - a) / (b - a));
const clock = () => performance.now() / 1000;
const noRay = () => {};
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);

export function rootOf(o) { while (o.parent) o = o.parent; return o; }

/* ---------- Effekt-Pool ---------- */

const KINDS = {
  flash:  { geo: () => new THREE.IcosahedronGeometry(0.5, 1), mat: () => new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }) },
  spark:  { geo: () => new THREE.OctahedronGeometry(0.5, 0), mat: () => new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }) },
  smoke:  { geo: () => new THREE.IcosahedronGeometry(0.5, 0), mat: () => new THREE.MeshStandardMaterial({ color: 0xd8d4cc, transparent: true, depthWrite: false, flatShading: true, roughness: 1 }) },
  drop:   { geo: () => new THREE.IcosahedronGeometry(0.5, 0), mat: () => new THREE.MeshStandardMaterial({ color: 0xf4fbff, transparent: true, depthWrite: false, flatShading: true, roughness: 0.3 }) },
  ring:   { geo: () => new THREE.RingGeometry(0.72, 1, 24).rotateX(-Math.PI / 2), mat: () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }) },
  disc:   { geo: () => new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), mat: () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }) },
  chunk:  { geo: () => new THREE.BoxGeometry(1, 1, 1), mat: () => new THREE.MeshStandardMaterial({ color: 0x7a5a36, transparent: true, flatShading: true, roughness: 1 }) },
  ball:   { geo: () => new THREE.SphereGeometry(0.5, 8, 6), mat: () => new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.6 }) },
  stone:  { geo: () => new THREE.DodecahedronGeometry(0.5, 0), mat: () => new THREE.MeshStandardMaterial({ color: 0x8f8a80, flatShading: true }) },
  rocket: { geo: () => new THREE.ConeGeometry(0.22, 1, 6).rotateZ(-Math.PI / 2), mat: () => new THREE.MeshStandardMaterial({ color: 0xa33a2c, flatShading: true, emissive: 0x401000 }) },
};
const SHARED = {};
const kindGeo = k => (SHARED[k] ||= KINDS[k].geo());

const pools = new WeakMap();
export function effectsFor(obj) {
  const root = obj && rootOf(obj);
  if (!root || !root.isScene) return null;
  let p = pools.get(root);
  if (!p) { p = makePool(root); pools.set(root, p); }
  return p;
}

function makePool(root) {
  const group = new THREE.Group(); group.name = 'anim-fx'; group.userData.noBounds = true; root.add(group);
  const free = {}, live = [];
  const MAX = 420;
  let last = clock();
  // unsichtbarer Taktgeber: läuft bei jedem Rendern der Szene
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  const ticker = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  ticker.frustumCulled = false; ticker.raycast = noRay; ticker.onBeforeRender = () => tick(); group.add(ticker);

  function take(kind) {
    let m = free[kind]?.pop();
    if (!m) {
      if (live.length >= MAX) { const old = live.shift(); release(old, false); }
      m = new THREE.Mesh(kindGeo(kind), KINDS[kind].mat()); m.raycast = noRay; m.castShadow = false; m.userData.kind = kind;
      m.userData.color0 = m.material.color.getHex();
      group.add(m);
    }
    m.visible = false; m.rotation.set(0, 0, 0); m.quaternion.identity();
    return m;
  }
  function release(p, splice = true) {
    p.m.visible = false; (free[p.m.userData.kind] ||= []).push(p.m);
    if (splice) { const i = live.indexOf(p); if (i >= 0) live.splice(i, 1); }
  }
  // Partikel: pos, vel, Lebensdauer, Größe s0→s1, Deckkraft, Schwerkraft g, Luftwiderstand drag, Verzögerung delay
  function spawn(kind, pos, o = {}) {
    const m = take(kind);
    const p = {
      m, t0: clock() + (o.delay || 0), life: o.life || 1, g: o.g || 0, drag: o.drag || 0,
      v: new THREE.Vector3(...(o.v || [0, 0, 0])), s0: o.s0 ?? 1, s1: o.s1 ?? o.s0 ?? 1, sv: o.sv || null,
      op: o.op ?? 1, pow: o.pow ?? 1, spin: o.spin || 0, floor: o.floor ?? null, float: !!o.float, onEnd: o.onEnd || null,
      emit: o.emit || null, orient: !!o.orient, wob: o.wob || 0, seed: Math.random() * 10,
    };
    m.position.copy(pos);
    m.material.color.setHex(o.color ?? m.userData.color0);
    if (m.material.transparent) m.material.opacity = 0;
    if (o.quat) m.quaternion.copy(o.quat);
    if (o.rot) m.rotation.set(...o.rot);
    live.push(p);
    return p;
  }
  function tick() {
    const t = clock(), dt = Math.min(0.1, t - last); last = t;
    if (dt <= 0) return;
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i], age = t - p.t0, m = p.m;
      if (age < 0) continue;
      const k = age / p.life;
      if (k >= 1) { const end = p.onEnd; release(p); end?.(m.position.clone()); continue; }
      m.visible = true;
      if (!(p.float && p.landed)) {
        p.v.y -= p.g * dt;
        if (p.drag) p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
        m.position.addScaledVector(p.v, dt);
      }
      if (p.floor !== null && m.position.y < p.floor && p.v.y < 0) {
        if (p.float) { m.position.y = p.floor; p.v.set(p.v.x * 0.2, 0, p.v.z * 0.2); p.landed = true; }
        else if (p.onEnd) { const end = p.onEnd; release(p); end(m.position.clone()); continue; }
      }
      if (p.float && p.landed) m.position.y = p.floor + Math.sin(t * 2 + p.seed) * 0.04;
      const s = lerp(p.s0, p.s1, 1 - (1 - k) * (1 - k));
      if (p.sv) m.scale.set(s * p.sv[0], s * p.sv[1], s * p.sv[2]); else m.scale.setScalar(s);
      if (m.material.transparent) m.material.opacity = p.op * Math.pow(1 - k, p.pow) * (p.wob ? 1 - p.wob * 0.5 * (1 + Math.sin(t * 40 + p.seed)) : 1);
      if (p.spin) { m.rotation.x += p.spin * dt; m.rotation.y += p.spin * 0.7 * dt; }
      if (p.orient && p.v.lengthSq() > 1e-4) m.quaternion.setFromUnitVectors(X, _v.copy(p.v).normalize());
      p.emit?.(m.position, dt, k);
    }
  }
  const R = (a = 1) => (Math.random() - 0.5) * 2 * a;

  const api = {
    spawn,
    // Rauchwolke: n Bällchen, steigen auf und zerfasern
    puff(pos, s = 1, { n = 3, color = 0xd8d4cc, dir = null, delay = 0, life = 2, rise = 0.6, op = 0.6 } = {}) {
      for (let i = 0; i < n; i++) {
        const v = [R(0.3) * s, (rise + Math.random() * 0.4) * s, R(0.3) * s];
        if (dir) { v[0] += dir.x * (1 + i * 0.5) * s; v[1] += dir.y * (1 + i * 0.5) * s; v[2] += dir.z * (1 + i * 0.5) * s; }
        spawn('smoke', _v2.copy(pos).add(_v.set(R(0.15) * s, R(0.1) * s, R(0.15) * s)), { v, drag: 1.6, life: life * (0.8 + Math.random() * 0.4), s0: 0.25 * s, s1: (1.1 + Math.random() * 0.5) * s, op, pow: 1.4, spin: R(1), color, delay: delay + i * 0.03 });
      }
    },
    // Mündungsfeuer in Richtung dir (Weltvektor) mit Rauch
    muzzle(pos, dir, s = 1, { delay = 0, smoke = true } = {}) {
      dir = _v2.copy(dir).normalize(); const d = dir.clone();
      _q.setFromUnitVectors(X, d);
      spawn('flash', pos, { life: 0.14, s0: 0.45 * s, s1: 0.7 * s, op: 1, pow: 0.7, delay, color: 0xfff0b0 });
      spawn('flash', pos.clone().addScaledVector(d, 0.35 * s), { life: 0.12, s0: 0.5 * s, s1: 0.9 * s, sv: [1.9, 0.6, 0.6], quat: _q, op: 0.95, delay, color: 0xffa040 });
      for (let i = 0; i < 3; i++) spawn('spark', pos.clone(), { v: [d.x * 6 * s + R(1.5) * s, d.y * 6 * s + R(1.5) * s + 1, d.z * 6 * s + R(1.5) * s], g: 6, life: 0.3, s0: 0.07 * s, s1: 0.02 * s, op: 1, delay });
      if (smoke) api.puff(pos.clone().addScaledVector(d, 0.3 * s), s, { n: 4, dir: d.multiplyScalar(1.4), delay: delay + 0.02, life: 2.2, rise: 0.35, op: 0.7 });
    },
    // Wasserfontäne mit Ring und Schaum
    splash(pos, s = 1) {
      const y = pos.y;
      spawn('ring', pos, { life: 1.1, s0: 0.3 * s, s1: 2.4 * s, op: 0.8, pow: 1.2 });
      spawn('disc', pos.clone().setY(y + 0.01), { life: 2.6, s0: 0.5 * s, s1: 1.6 * s, op: 0.55, pow: 1.5 });
      spawn('drop', pos.clone(), { v: [0, 4.2 * s, 0], g: 9, life: 0.9, s0: 0.5 * s, s1: 0.25 * s, sv: [0.55, 2.4, 0.55], op: 0.9, pow: 2 });
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * TAU, r = 1 + Math.random() * 1.5;
        spawn('drop', pos.clone(), { v: [Math.cos(a) * r * s, (3.5 + Math.random() * 3) * s, Math.sin(a) * r * s], g: 12, life: 0.8 + Math.random() * 0.4, s0: (0.12 + Math.random() * 0.1) * s, s1: 0.05 * s, op: 0.9 });
      }
    },
    // Einschlag an Land: Erdbrocken, Staub, kurzer Blitz
    dirt(pos, s = 1, { color = 0x7a5a36 } = {}) {
      spawn('flash', pos, { life: 0.12, s0: 0.5 * s, s1: 1.0 * s, op: 0.8, color: 0xffb050 });
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * TAU, r = 1 + Math.random() * 2;
        spawn('chunk', pos.clone(), { v: [Math.cos(a) * r * s, (3 + Math.random() * 3) * s, Math.sin(a) * r * s], g: 13, life: 0.9 + Math.random() * 0.3, s0: (0.09 + Math.random() * 0.1) * s, s1: 0.06 * s, op: 1, pow: 0.3, spin: R(9), color: i % 3 ? color : 0x5c4a36 });
      }
      api.puff(pos, s * 1.2, { n: 4, color: 0xb89e78, life: 1.8, rise: 0.8, op: 0.55 });
    },
    // Explosion mit Feuer (Rakete, Pulverfass)
    explode(pos, s = 1) {
      spawn('flash', pos, { life: 0.25, s0: 0.6 * s, s1: 1.8 * s, op: 1, pow: 0.8, color: 0xffc060 });
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * TAU, e = Math.random() * 1.2;
        spawn('spark', pos.clone(), { v: [Math.cos(a) * 4 * s, (2 + e * 4) * s, Math.sin(a) * 4 * s], g: 9, life: 0.6 + Math.random() * 0.4, s0: 0.12 * s, s1: 0.03 * s, op: 1 });
      }
      api.puff(pos, s * 1.4, { n: 5, color: 0x4a4440, life: 2.4, rise: 1.1, op: 0.75 });
    },
    // Trümmer: Planken fliegen und treiben dann auf dem Wasser
    debris(pos, s = 1, waterY = 0.15) {
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * TAU, r = 1 + Math.random() * 3;
        spawn('chunk', pos.clone().add(_v.set(R(1.5) * s, 0, R(1.5) * s)), { v: [Math.cos(a) * r * s, (2 + Math.random() * 4) * s, Math.sin(a) * r * s], g: 10, life: 6 + Math.random() * 3, s0: 0.3 * s, s1: 0.3 * s, sv: [1.6, 0.15, 0.35], op: 1, pow: 0.15, spin: R(5), floor: waterY, float: true, color: [0x6b4426, 0x5a3920, 0x8a6a48][i % 3] });
      }
    },
    // Blasen und Schaum (sinkende Schiffe)
    foam(pos, s = 1) {
      spawn('disc', pos, { life: 2.2, s0: 0.3 * s, s1: 1.4 * s, op: 0.6, pow: 1.3 });
      for (let i = 0; i < 3; i++) spawn('drop', pos.clone().add(_v.set(R(0.8) * s, 0, R(0.8) * s)), { v: [0, 0.6 + Math.random() * 0.6, 0], life: 0.7, s0: 0.12 * s, s1: 0.25 * s, op: 0.8, delay: i * 0.15 });
    },
    // Geschoss auf Wurfbahn (für Vorführungen ohne Spiel); onEnd(pos) beim Aufschlag
    lob(kind, from, vel, { g = 9.8, life = 3, size = 0.25, floor = null, onEnd = null, trail = false } = {}) {
      const emit = trail ? (p, dt) => { if (Math.random() < dt * 40) { spawn('spark', p.clone(), { v: [R(0.5), R(0.5), R(0.5)], life: 0.35, s0: 0.14, s1: 0.03, op: 1, color: 0xffb040 }); spawn('smoke', p.clone(), { v: [0, 0.4, 0], life: 1.1, s0: 0.12, s1: 0.5, op: 0.45, pow: 1.4, color: 0x9a948c }); } } : null;
      return spawn(kind, from, { v: [vel.x, vel.y, vel.z], g, life, s0: size, s1: size, op: 1, floor, onEnd, emit, orient: kind === 'rocket', spin: kind === 'stone' ? 4 : 0 });
    },
    // Feuerschweif (je Bild für fliegende Raketen)
    trail(pos, dt, s = 1) {
      if (Math.random() < dt * 45) spawn('spark', pos.clone(), { v: [R(0.6), R(0.6), R(0.6)], life: 0.35, s0: 0.16 * s, s1: 0.03 * s, op: 1, color: 0xffb040 });
      if (Math.random() < dt * 25) spawn('smoke', pos.clone(), { v: [0, 0.4, 0], life: 1.2, s0: 0.15 * s, s1: 0.6 * s, op: 0.45, pow: 1.4, color: 0x9a948c });
    },
    spark(pos, s = 1, color = 0xffa040) { spawn('spark', pos, { v: [R(1), 1 + Math.random(), R(1)], g: 4, life: 0.4, s0: 0.1 * s, s1: 0.02 * s, color }); },
  };
  return api;
}

/* ---------- Geschütze: Mündungen finden und feuern ---------- */

// Markiert eine Mündung: lokale +x-Richtung = Schussrichtung. side: ±1 für Breitseiten (Schiffe)
export function muzzleMark(parent, x, y, z, ry = 0, side = 0) {
  const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = ry; o.userData.gun = true; o.userData.side = side; parent.add(o); return o;
}
function gunsOf(obj) {
  if (!obj.userData._guns) { const l = []; obj.traverse(o => { if (o.userData.gun) l.push(o); }); obj.userData._guns = l; }
  return obj.userData._guns;
}
// Feuert die zum Ziel passende Kanone eines Objekts (Schiff, Fort, Kanone). Liefert die Weltposition der Mündung oder null.
export function fireFrom(obj, target, { scale = 1, ripple = true } = {}) {
  const guns = gunsOf(obj);
  const fx = effectsFor(obj);
  if (!guns.length || !fx) return null;
  obj.updateMatrixWorld(true);
  let best = null, bestScore = -1e9;
  const cand = [];
  for (const g of guns) {
    const p = g.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(1, 0, 0).transformDirection(g.matrixWorld);
    const to = _v.copy(target).sub(p); const dist = to.length(); to.normalize();
    const score = d.x * to.x + d.z * to.z - dist * 0.002;
    cand.push({ g, p, d, score });
    if (score > bestScore) { bestScore = score; best = cand.at(-1); }
  }
  const shots = [best];
  if (ripple && best.g.userData.side) {
    // Breitseite: weitere Pforten derselben Seite feuern kurz nacheinander
    const same = cand.filter(c => c !== best && c.g.userData.side === best.g.userData.side).sort(() => Math.random() - 0.5);
    shots.push(...same.slice(0, 2));
  }
  shots.forEach((c, i) => { fx.muzzle(c.p, c.d, scale, { delay: i * 0.13 }); c.g.parent?.userData.recoil?.(); });
  // Rückstoß des Schiffs (Krängung weg von der feuernden Seite)
  let o = obj; while (o && !o.userData.kick) o = o.parent;
  if (!o) obj.traverse(x => { if (!o && x.userData.kick) o = x; });
  o?.userData.kick(best.g.userData.side || 0);
  return best.p;
}

/* ---------- Figuren ---------- */

const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * Macht aus einer Baukasten-Figur eine animierte Figur.
 * parts: { rig, legs, knees, arms, head }  – rig ist die innere Gruppe mit dem ganzen Körper (Drehpunkt Füße)
 * opts:  weapon: 'sword' | 'musket' | 'pistol' | 'bayonet' | null, gun: Gruppe der Muskete (Pose wird gesetzt),
 *        muzzle: Object3D an der Laufmündung, work: 'hammer' | 'chop' | 'fish' | 'stir' | 'flag' | 'ram' | 'drink' | 'brush' | 'hop' | 'carry' | 'saw',
 *        seed, period (Sekunden zwischen Vorführ-Aktionen)
 */
export function rigFigure(g, parts, opts = {}) {
  const { rig, legs = [], knees = [], arms = [], head } = parts;
  const { weapon = null, gun = null, muzzle = null, work = null, seed = 1 } = opts;
  const ph0 = hash(seed) * TAU;
  const baseA = arms.map(a => [a.rotation.z, a.rotation.x, a.rotation.y, !!a.userData.hold]);
  const baseL = legs.map(l => [l.rotation.z, l.rotation.x]);
  // Muskete: Ausgangslage (wie gebaut) und Anschlag
  const gunBase = gun && { p: gun.position.clone(), r: gun.rotation.clone() };
  const gunAim = gun && (opts.aim || { p: new THREE.Vector3(0.06, 0.76, 0.1), r: new THREE.Euler(0, 0, -0.03) });
  const period = opts.period || (weapon === 'musket' || weapon === 'bayonet' ? 3.6 : weapon ? 2.4 : 0);
  let act = null, dead = null, nextAuto = null;
  const P = { y: 0, lean: 0, roll: 0, twist: 0, fx: 0, fz: 0, lz: [0, 0], lx: [0, 0], kn: [0, 0], az: [0, 0], ax: [0, 0], ay: [0, 0], hy: 0, hz: 0, aim: 0, kick: 0 };
  g.userData.auto ??= true;
  g.userData.phase = ph0;

  function reset() {
    P.y = P.lean = P.roll = P.twist = P.fx = P.fz = P.hy = P.hz = P.aim = P.kick = 0;
    for (let i = 0; i < 2; i++) { P.lz[i] = baseL[i]?.[0] || 0; P.lx[i] = baseL[i]?.[1] || 0; P.kn[i] = 0; P.az[i] = baseA[i]?.[0] || 0; P.ax[i] = baseA[i]?.[1] || 0; P.ay[i] = baseA[i]?.[2] || 0; }
  }
  function apply() {
    rig.position.set(P.fx, P.y, P.fz); rig.rotation.set(P.roll, P.twist, P.lean);
    legs.forEach((l, i) => { l.rotation.z = P.lz[i]; l.rotation.x = P.lx[i]; });
    knees.forEach((k, i) => { if (k) k.rotation.z = P.kn[i]; });
    arms.forEach((a, i) => { a.rotation.z = P.az[i]; a.rotation.x = P.ax[i]; a.rotation.y = P.ay[i]; });
    if (head) { head.rotation.y = P.hy; head.rotation.z = P.hz; }
    if (gun) {
      const k = P.aim;
      gun.position.lerpVectors(gunBase.p, gunAim.p, k); gun.position.x -= P.kick * 0.07;
      gun.rotation.set(lerp(gunBase.r.x, gunAim.r.x, k), lerp(gunBase.r.y, gunAim.r.y, k), lerp(gunBase.r.z, gunAim.r.z, k) + P.kick * 0.25);
    }
  }
  const held = i => baseA[i]?.[3];
  function walkPose(t, run = false) {
    const ph = t * (run ? 1.45 : 1) * 9, a = run ? 0.85 : 0.5;
    for (let i = 0; i < 2; i++) {
      const s = Math.sin(ph + i * Math.PI), c = Math.cos(ph + i * Math.PI);
      P.lz[i] += s * a;
      P.kn[i] = -(run ? 1.3 : 0.75) * Math.max(0, c) - (run ? 0.25 : 0.05);
      if (!held(i)) P.az[i] += Math.sin(ph + i * Math.PI + Math.PI) * (run ? 0.75 : 0.4) + (run ? 0.35 : 0);
      else P.az[i] += Math.sin(ph + i * Math.PI + Math.PI) * 0.06;
    }
    const c = Math.abs(Math.cos(ph));
    P.y += run ? 0.05 * (c - 0.55) : 0.032 * (c - 1);
    P.lean += run ? -0.2 : -0.04;
    P.roll += Math.sin(ph) * (run ? 0.03 : 0.035);
    P.twist += Math.sin(ph) * (run ? 0.1 : 0.07);
    P.hy += -Math.sin(ph) * 0.05 + Math.sin(t * 0.37 + ph0) * 0.12;
  }
  function idlePose(t) {
    const tt = t + ph0 * 3, br = Math.sin(tt * 1.7);
    P.y += br * 0.005;
    const w = Math.sin(tt * 0.33) + 0.35 * Math.sin(tt * 0.81);
    P.roll += w * 0.022; P.fz += w * 0.012;
    P.kn[0] -= Math.max(0, -w) * 0.12; P.kn[1] -= Math.max(0, w) * 0.12;
    for (let i = 0; i < 2; i++) { P.az[i] += br * 0.025 * (held(i) ? 0.5 : 1); P.ax[i] += (i ? -1 : 1) * (0.04 + br * 0.015) * (held(i) ? 0 : 1); }
    // umsehen: ruhige Phasen mit gelegentlichem Kopfdrehen
    const look = Math.sin(tt * 0.29) * 0.5 + Math.sin(tt * 0.71 + 1) * 0.25;
    P.hy += Math.sign(look) * Math.pow(Math.abs(look), 1.6) * 0.7;
    P.hz += Math.sin(tt * 0.43) * 0.05;
  }
  // Arbeitsschleifen (laufen ohne Ende, wenn die Figur nicht geht)
  function workPose(t) {
    const tt = t + ph0;
    switch (work) {
      case 'hammer': { const k = (tt * 0.9) % 1; const up = k < 0.6 ? seg(k, 0, 0.6) : 1 - seg(k, 0.6, 0.72); P.az[1] = lerp(0.9, 2.6, up); P.ax[1] = -0.1; P.az[0] = 0.7; P.lean -= 0.12 + (1 - up) * 0.06; P.hz -= 0.15; break; }
      case 'chop': { const k = (tt * 0.75) % 1; const up = k < 0.62 ? seg(k, 0, 0.62) : 1 - seg(k, 0.62, 0.75); const z = lerp(0.75, 3.1, up); P.az[0] = P.az[1] = z; P.ax[0] = 0.25; P.ax[1] = -0.25; P.lean -= lerp(0.25, -0.05, up); P.y -= (1 - up) * 0.03; P.kn[0] = P.kn[1] = -(1 - up) * 0.2; break; }
      case 'saw': { const s = Math.sin(tt * 5); P.az[1] = 1.1 + s * 0.35; P.az[0] = 0.5; P.lean -= 0.18; P.fx += s * 0.03; break; }
      case 'fish': { const k = (tt * 0.12) % 1, pull = k > 0.85 ? Math.sin((k - 0.85) / 0.15 * Math.PI) : 0; P.az[1] += Math.sin(tt * 2.1) * 0.06 - pull * 0.9; P.lean += pull * 0.08; idlePose(t); break; }
      case 'stir': { P.az[1] += Math.sin(tt * 3) * 0.25; P.ax[1] += Math.cos(tt * 3) * 0.25; P.lean -= 0.08; P.hz -= 0.12; break; }
      case 'flag': { const s = Math.sin(tt * 2.2); P.az[0] += s * 0.3; P.ax[0] += Math.cos(tt * 2.2) * 0.15; P.roll += s * 0.03; P.twist += s * 0.08; break; }
      case 'ram': { const k = (tt * 0.5) % 1, push = Math.sin(k * TAU); P.az[1] += 0.9 + push * 0.55; P.az[0] += 0.9 + push * 0.5; P.fx += push * 0.06; P.lean -= 0.15 + push * 0.05; break; }
      case 'drink': { const k = (tt * 0.18) % 1, up = seg(k, 0.7, 0.78) * (1 - seg(k, 0.92, 1)); P.az[1] = lerp(P.az[1], 2.4, up); P.ax[1] = lerp(P.ax[1], 0.5, up); P.hz += up * 0.35; idlePose(t); break; }
      case 'brush': { const s = Math.sin(tt * 4); P.az[1] = 1.2 + s * 0.25; P.ax[1] += Math.cos(tt * 4) * 0.2; P.lean -= 0.1; break; }
      case 'hop': { const k = (tt * 1.1) % 1, j = Math.sin(k * Math.PI); P.y += j * 0.18; P.kn[0] = P.kn[1] = -(1 - j) * 0.5; P.az[0] += j * 2.4; P.az[1] += j * 2.4; break; }
      default: idlePose(t);
    }
  }
  // Einmal-Aktionen
  const ACTS = {
    slash: { dur: 0.75, hitAt: 0.5, pose(k) {
      const wind = seg(k, 0, 0.38), strike = seg(k, 0.38, 0.52), back = seg(k, 0.62, 1);
      const z0 = P.az[1];
      P.az[1] = lerp(lerp(lerp(z0, 3.9, wind), 0.95, strike), z0, back);
      P.ax[1] += lerp(lerp(-0.35 * wind, 0.35, strike), 0, back);
      P.twist += lerp(lerp(0.3 * wind, -0.35, strike), 0, back);
      P.fx += lerp(0.14 * strike, 0, back); P.lean += lerp(lerp(0.06 * wind, -0.16, strike), 0, back);
      P.lz[0] += lerp(0.4 * strike, 0, back); P.lz[1] -= lerp(0.25 * strike, 0, back); P.kn[1] -= lerp(0.3 * strike, 0, back);
      P.az[0] += lerp(lerp(0.4 * wind, -0.5, strike), 0, back);
    } },
    thrust: { dur: 0.6, hitAt: 0.42, pose(k) {
      const pull = seg(k, 0, 0.3), out = seg(k, 0.3, 0.45), back = seg(k, 0.6, 1);
      const z0 = P.az[1];
      P.az[1] = lerp(lerp(lerp(z0, 0.6, pull), 1.6, out), z0, back);
      P.fx += lerp(lerp(-0.04 * pull, 0.22, out), 0, back); P.lean += lerp(-0.2 * out, 0, back);
      P.lz[0] += lerp(0.55 * out, 0, back); P.lz[1] -= lerp(0.35 * out, 0, back); P.kn[1] -= lerp(0.4 * out, 0, back);
      P.twist += lerp(lerp(0.2 * pull, -0.25, out), 0, back); P.az[0] += lerp(-0.6 * out, 0, back);
    } },
    // Muskete: anlegen, zielen, Schuss (Rückstoß), absetzen
    fire: { dur: 1.7, hitAt: 0.5, pose(k) {
      const up = seg(k, 0, 0.32), down = seg(k, 0.78, 1), aim = up * (1 - down);
      P.aim = aim; P.kick = k > 0.5 ? Math.exp(-(k - 0.5) * 30) * (k < 0.78 ? 1 : 0) : 0;
      P.az[1] = lerp(P.az[1], 1.25, aim); P.ax[1] = lerp(P.ax[1], -0.15, aim); P.ay[1] = lerp(P.ay[1], 0, aim);
      P.az[0] = lerp(P.az[0], 1.5, aim); P.ax[0] = lerp(P.ax[0], 0, aim); P.ay[0] = lerp(P.ay[0], -0.45, aim);
      P.hz -= 0.12 * aim; P.hy += 0.1 * aim; P.twist += 0.15 * aim;
      P.lz[0] += 0.25 * aim; P.lz[1] -= 0.15 * aim; P.kn[1] -= 0.1 * aim;
      P.lean += P.kick * 0.12; P.fx -= P.kick * 0.04;
    } },
    pistol: { dur: 1.1, hitAt: 0.45, pose(k) {
      const up = seg(k, 0, 0.3), down = seg(k, 0.75, 1), aim = up * (1 - down), kick = k > 0.45 ? Math.exp(-(k - 0.45) * 25) : 0;
      P.az[0] = lerp(P.az[0], 1.55 + kick * 0.5, aim); P.ax[0] = lerp(P.ax[0], 0.1, aim); P.twist -= 0.3 * aim; P.hy -= 0.15 * aim;
    } },
    stab: { dur: 0.7, hitAt: 0.45, pose(k) {
      const up = seg(k, 0, 0.25), out = seg(k, 0.3, 0.45), back = seg(k, 0.6, 1), aim = up * (1 - back);
      P.aim = aim; P.az[1] = lerp(P.az[1], 1.25, aim); P.az[0] = lerp(P.az[0], 1.5, aim); P.ay[0] = lerp(P.ay[0], -0.45, aim);
      P.fx += lerp(0.22 * out, 0, back); P.lean += lerp(-0.18 * out, 0, back); P.lz[0] += lerp(0.5 * out, 0, back); P.kn[1] -= 0.3 * out * (1 - back);
    } },
    hit: { dur: 0.4, pose(k) { const s = Math.sin(k * Math.PI); P.lean += s * 0.25; P.fx -= s * 0.06; P.hz += s * 0.3; P.az[0] += s * 0.5; P.az[1] += s * 0.4; } },
    cheer: { dur: 1.2, pose(k) { const s = Math.sin(k * Math.PI); P.az[0] = lerp(P.az[0], -3.0, s); P.y += Math.abs(Math.sin(k * TAU * 2)) * 0.08 * s; P.hz += 0.2 * s; } },
  };
  function deathPose(t) {
    if (dead.t0 === null) dead.t0 = t;
    const k = clamp01((t - dead.t0) / 1.1);
    const buckle = seg(k, 0, 0.3), fall = clamp01((k - 0.2) / 0.65), fe = fall * fall, land = k > 0.85 ? Math.sin((k - 0.85) / 0.15 * Math.PI) * 0.06 : 0;
    P.kn[0] = P.kn[1] = -0.9 * buckle * (1 - fe * 0.7); P.lz[0] += 0.5 * buckle; P.lz[1] += 0.3 * buckle;
    P.y += -0.12 * buckle * (1 - fe) + 0.08 * fe;
    P.lean += (Math.PI / 2 - 0.05) * fe - land; P.fx -= 0.15 * fe;
    P.az[0] = lerp(P.az[0], -2.4, buckle); P.az[1] = lerp(P.az[1], -2.0, buckle); P.ax[0] += 0.5 * fe; P.ax[1] -= 0.6 * fe;
    P.hz += 0.35 * buckle; P.hy += 0.4 * fe; P.aim = 0;
  }
  function overlay(t) {
    if (!act) return;
    if (act.t0 === null) act.t0 = t;
    const k = (t - act.t0) / act.dur;
    if (k >= 1) { if (act.cb && !act.fired) { act.fired = true; act.trigger(); } act = null; return; }
    if (!act.fired && act.hitAt != null && k >= act.hitAt) { act.fired = true; act.trigger(); }
    act.pose(Math.max(0, k));
  }
  function frame(t, mode) {
    reset();
    if (dead) { deathPose(t); apply(); return; }
    if (mode === 'walk') walkPose(t);
    else if (mode === 'run') walkPose(t, true);
    else if (mode === 'work') workPose(t);
    else idlePose(t);
    overlay(t);
    apply();
  }
  const start = (name, cb, onFire) => {
    if (dead || (act && act.name !== 'hit')) return false;
    const A = ACTS[name];
    act = { name, t0: null, dur: A.dur, hitAt: A.hitAt, pose: A.pose, cb, fired: false, trigger: () => {
      onFire?.();
      if (!cb) return;
      const p = muzzle ? muzzle.getWorldPosition(new THREE.Vector3()) : g.getWorldPosition(new THREE.Vector3());
      if (!muzzle) p.y += 0.6 * g.getWorldScale(_v).y;
      cb(p);
    } };
    return true;
  };
  const flash = () => {
    if (!muzzle) return;
    const fx = effectsFor(g); if (!fx) return;
    const p = muzzle.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(1, 0, 0).transformDirection(muzzle.matrixWorld);
    const s = g.getWorldScale(_v).x;
    fx.muzzle(p, d, 0.45 * s);
  };
  let swing = 0;
  Object.assign(g.userData, {
    walk: t => frame(t, 'walk'),
    run: t => frame(t, 'run'),
    idle: t => frame(t, 'idle'),
    work: t => frame(t, work ? 'work' : 'idle'),
    // melee: Säbel (Hieb/Stich abwechselnd), Bajonett, sonst Faustschlag mit dem Arm
    attack: cb => weapon === 'musket' || weapon === 'bayonet' ? start('stab', cb) : start(weapon === 'sword' && swing++ % 3 === 2 ? 'thrust' : 'slash', cb),
    shoot: cb => weapon === 'musket' || weapon === 'bayonet' ? start('fire', cb, flash) : weapon === 'sword' && muzzle ? start('pistol', cb, flash) : false,
    hit: () => { if (!dead && !act) start('hit'); },
    cheer: () => start('cheer'),
    die: () => { if (!dead) { dead = { t0: null }; act = null; } },
    revive: () => { dead = null; act = null; },
    busy: () => !!act,
  });
  Object.defineProperty(g.userData, 'dead', { get: () => !!dead, enumerable: false, configurable: true });
  g.userData.update = t => {
    if (g.userData.auto !== false && period && !dead) {
      nextAuto ??= t + 0.5 + hash(seed + 3) * period;
      if (t >= nextAuto) { nextAuto = t + period; (weapon === 'musket' || weapon === 'bayonet') ? g.userData.shoot() : g.userData.attack(); }
    }
    frame(t, work ? 'work' : 'idle');
  };
  return g;
}

// Einfache Deckfigur (ganz zusammengeführt, ein Draw-Call): dreht sich, schaut umher, atmet
export function liteIdle(g, seed = 1) {
  const p0 = hash(seed) * TAU; let ry0 = null, y0 = null;
  g.userData.update = t => {
    if (ry0 === null) { ry0 = g.rotation.y; y0 = g.position.y; }
    const tt = t + p0 * 4;
    const turn = Math.sin(tt * 0.21) * 0.7 + Math.sin(tt * 0.53) * 0.3;
    g.rotation.y = ry0 + Math.sign(turn) * Math.pow(Math.abs(turn), 1.5) * 0.9;
    g.position.y = y0 + Math.max(0, Math.sin(tt * 0.9)) * 0.004;
    g.rotation.z = Math.sin(tt * 0.6) * 0.03;
  };
  g.userData.walk = g.userData.idle = () => {};
  return g;
}

/* ---------- Schiffe: Seegang, Rückstoß, Bugwelle, Kielwasser ---------- */

const wakeMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
function makeWake(ship, stern, width) {
  const N = 30, geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 2 * 3), col = new Float32Array(N * 2 * 4).fill(1), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4)); geo.setIndex(idx);
  geo.setDrawRange(0, 0);
  const m = new THREE.Mesh(geo, wakeMat()); m.frustumCulled = false; m.renderOrder = 2; m.raycast = noRay; m.userData.noBounds = true;
  const pts = []; const LIFE = 6;
  const sp = new THREE.Vector3(), w = new THREE.Vector3(), dir = new THREE.Vector3();
  m.onBeforeRender = () => {
    if (rootOf(ship) !== rootOf(m)) { m.removeFromParent(); geo.dispose(); m.material.dispose(); ship.userData._wake = null; return; }
    let vis = true; for (let o = ship; o; o = o.parent) if (!o.visible) { vis = false; break; }
    const t = clock();
    while (pts.length && t - pts[pts.length - 1].t > LIFE) pts.pop();
    if (!vis) { pts.length = 0; geo.setDrawRange(0, 0); return; }
    ship.localToWorld(sp.copy(stern));
    const wy = (ship.parent ? ship.parent.getWorldPosition(w).y : 0) + 0.13;
    const speed = ship.userData._speed || 0, k = clamp01(speed / 4);
    const head = pts[0];
    if (!head || Math.hypot(sp.x - head.x, sp.z - head.z) > 0.9) {
      if (k > 0.05) pts.unshift({ x: sp.x, z: sp.z, t, a: k });
      if (pts.length > N - 1) pts.length = N - 1;
    }
    if (!pts.length) { geo.setDrawRange(0, 0); return; }
    // Querrichtung aus der Fahrtrichtung
    const list = [{ x: sp.x, z: sp.z, t, a: k }, ...pts];
    for (let i = 0; i < list.length; i++) {
      const p = list[i], q = list[Math.min(i + 1, list.length - 1)], o = list[Math.max(i - 1, 0)];
      dir.set(o.x - q.x, 0, o.z - q.z); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
      const age = t - p.t, ww = width * (0.45 + age * 0.45), al = 0.55 * p.a * Math.pow(clamp01(1 - age / LIFE), 1.4) * (i ? 1 : 0.6);
      pos[i * 6] = p.x - dir.z * ww; pos[i * 6 + 1] = wy; pos[i * 6 + 2] = p.z + dir.x * ww;
      pos[i * 6 + 3] = p.x + dir.z * ww; pos[i * 6 + 4] = wy; pos[i * 6 + 5] = p.z - dir.x * ww;
      col[i * 8 + 3] = al; col[i * 8 + 7] = al;
    }
    const last = list.length - 1; col[last * 8 + 3] = col[last * 8 + 7] = 0;
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, Math.max(0, last) * 6);
  };
  return m;
}
// Bugwelle: zwei weiße Schaumstreifen, die mit der Fahrt sichtbar werden
function bowWave(g, bow, hw) {
  const len = hw * 3.2, mk = s => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([bow, 0, 0, bow - len, 0, s * (hw + 0.9), bow - len * 0.92, 0, s * (hw + 0.45), bow - 0.15, 0, s * 0.12], 3));
    geo.setIndex(s > 0 ? [0, 3, 1, 3, 2, 1] : [0, 1, 3, 3, 1, 2]);
    return geo;
  };
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const grp = new THREE.Group(); grp.userData.noBounds = true; grp.userData.noBake = true;
  for (const s of [1, -1]) { const m = new THREE.Mesh(mk(s), mat); m.raycast = noRay; m.castShadow = false; grp.add(m); }
  grp.position.y = 0.06; g.add(grp);
  return (k, t) => { mat.opacity = Math.min(0.8, k * 0.9) * (0.8 + Math.sin(t * 7) * 0.2); grp.visible = k > 0.03; grp.scale.set(1, 1, 0.8 + k * 0.4 + Math.sin(t * 5) * 0.05); };
}
/**
 * Bewegung eines Schiffsmodells (Bug +x). Ersetzt das alte Schaukeln, gleiche Grundwerte:
 * roll/pitch/bob: Amplituden, fr/fp/fb: Frequenzen; bow/stern: x von Bug und Heck, hw: halbe Breite.
 * Fahrt wird aus der Weltbewegung gemessen. userData.kick(side) für Rückstoß, _speed für das Kielwasser.
 */
export function shipMotion(g, { roll = 0.035, pitch = 0.025, bob = 0.06, fr = 0.8, fp = 0.55, fb = 1.1, bow = 6, stern = -6, hw = 1.9, wake = true, extra = null } = {}) {
  let lastT = null, lx = 0, lz = 0, speed = 0, yaw = null, yawRate = 0, kickT = -9, kickSide = 0;
  const bw = wake ? bowWave(g, bow, hw) : null, sternP = new THREE.Vector3(stern, 0, 0);
  g.userData.kick = side => { kickT = lastT ?? 0; kickSide = side; };
  return t => {
    const dt = lastT === null ? 0 : Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
    if (g.parent) {
      const e = g.matrixWorld.elements, x = e[12], z = e[14];
      if (dt > 0) {
        const v = Math.min(20, Math.hypot(x - lx, z - lz) / dt);
        speed += (v - speed) * Math.min(1, dt * 2.5);
        const y = Math.atan2(-e[2], e[0]);
        if (yaw !== null) { let d = y - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yawRate += (d / dt - yawRate) * Math.min(1, dt * 2); }
        yaw = y;
      }
      lx = x; lz = z;
    }
    const k = Math.min(1.5, speed / 5);
    const ka = t - kickT, kick = ka >= 0 && ka < 2.5 ? Math.min(1, ka / 0.06) * Math.exp(-ka * 2.2) * Math.cos(ka * 6) : 0;
    g.rotation.z = Math.sin(t * fr) * roll * (1 + k * 0.5) + Math.sin(t * fr * 2.3 + 1) * roll * 0.25 * k + k * 0.015;
    g.rotation.x = Math.sin(t * fp) * pitch + THREE.MathUtils.clamp(-yawRate * k * 0.25, -0.08, 0.08) - kickSide * kick * 0.07;
    g.position.y = Math.sin(t * fb) * bob + Math.sin(t * fb * 1.9) * bob * 0.3 * k;
    g.userData._speed = speed;
    if (bw) bw(clamp01(speed / 4), t);
    if (wake && speed > 0.4 && !g.userData._wake) {
      const root = rootOf(g);
      if (root.isScene) { const w = makeWake(g, sternP, hw * 0.7); root.add(w); g.userData._wake = w; }
    }
    extra?.(t, k);
  };
}

// Möwen, die in wechselnden Kreisen um einen Punkt segeln (3 Meshes je Vogel, Flügelschlag mit Gleitphasen).
let gullGeo = null;
export function seagulls(n = 3, radius = 4, height = 9, seed = 1) {
  if (!gullGeo) {
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.09, 0, 0, 0.09, 0.42, 0.03, 0.02], 3));
    w.computeVertexNormals();
    gullGeo = { wing: w, body: new THREE.ConeGeometry(0.06, 0.34, 5).rotateZ(-Math.PI / 2), mat: new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8, side: THREE.DoubleSide }) };
  }
  const g = new THREE.Group(); g.userData.noBounds = true;
  const birds = [];
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group();
    b.add(new THREE.Mesh(gullGeo.body, gullGeo.mat));
    const wl = new THREE.Mesh(gullGeo.wing, gullGeo.mat), wr = new THREE.Mesh(gullGeo.wing, gullGeo.mat);
    wl.rotation.y = Math.PI / 2; wr.rotation.y = -Math.PI / 2;
    const pl = new THREE.Group(), pr = new THREE.Group(); pl.add(wl); pr.add(wr); b.add(pl, pr);
    g.add(b); birds.push({ b, pl, pr, ph: seed * 1.7 + i * TAU / n, sp: 0.32 + ((seed * 7 + i * 3) % 5) * 0.04, r: radius * (0.75 + i * 0.2) });
  }
  g.userData.update = t => {
    for (const o of birds) {
      const a = o.ph + t * o.sp, r = o.r * (1 + 0.18 * Math.sin(t * 0.21 + o.ph));
      o.b.position.set(Math.cos(a) * r, height + Math.sin(t * 0.5 + o.ph * 2) * 0.8, Math.sin(a) * r);
      o.b.rotation.set(0, -a - Math.PI / 2, -0.35);
      const glide = Math.sin(t * 0.7 + o.ph) > 0.2, f = glide ? 0.12 : Math.sin(t * 11 + o.ph) * 0.55;
      o.pl.rotation.x = -f; o.pr.rotation.x = f;
    }
  };
  return g;
}
