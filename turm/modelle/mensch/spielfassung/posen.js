// Extremposen zum Bauen (posen.mjs) und zum Prüfen (vorschau/spielfassung.html): { name: { knochen: Quaternion } }
// Winkel in Grad; Arme: Drehung um Z hebt seitlich, um Y führt nach vorn, um X schwenkt vor/zurück.
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion, G = Math.PI / 180;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), d = (a, g) => new Q().setFromAxisAngle(a, g * G);
export function extremposen(rig) {
  const A = rig.arm, beuge = (s, g) => d(A[s].achse, g);
  return {
    ...(rig.p.kiefer ? { maul: { kiefer: d(X, 38), hals: d(X, -15) } } : {}),           // Ork: Mundhöhle, Zähne und Zunge werden nur hier sichtbar
    schritt: { oberschenkel_l: d(X, -55), unterschenkel_l: d(X, 60), oberschenkel_r: d(X, 22), unterschenkel_r: d(X, 45), fuss_r: d(X, 25), unterarm_l: beuge('l', 85), unterarm_r: beuge('r', 40), oberarm_l: d(X, -30), oberarm_r: d(X, 30), rumpf: d(Y, 12), hals: d(Y, 20) },
    knie: { oberschenkel_l: d(X, -88), unterschenkel_l: d(X, 105), oberschenkel_r: d(X, -30), unterschenkel_r: d(X, 110), unterarm_l: beuge('l', 120), unterarm_r: beuge('r', 120), oberarm_l: d(Z, -35), oberarm_r: d(Z, 35), rumpf: d(X, 22), hals: d(X, 20), kopf: d(X, 12) },
    arme_hoch: { oberarm_l: d(Z, 85), oberarm_r: d(Z, -85), unterarm_l: beuge('l', 25), unterarm_r: beuge('r', 90), rumpf: d(X, -10), hals: d(X, -18), kopf: d(X, -14), hand_l: d(Z, 35), hand_r: d(Z, -35) },
    schuss: { rumpf: d(Y, -38), brust: d(Y, -22), hals: d(Y, 35), kopf: d(Y, 22), oberarm_l: d(Z, 45).multiply(d(Y, -25)), oberarm_r: d(Z, -48).multiply(d(Y, -20)), unterarm_r: beuge('r', 125), hand_l: d(X, -25), hand_r: d(X, 25), oberschenkel_l: d(Z, 14), oberschenkel_r: d(Z, -14) },
  };
}
