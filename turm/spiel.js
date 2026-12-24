// Grenzwacht – Spielkern: Szene, Wellen, Türme, Schießen, Idle-Fortschritt, Oberfläche, Speichern.
import * as THREE from 'three';
import { WEG, WEG_BREITE, PLAETZE, TOR, FELD } from './karte.js';
import * as D from './daten.js';
import * as P from './platzhalter.js';

const URL_P = new URLSearchParams(location.search);
const TEST = URL_P.has('test');
const SCHLUESSEL = TEST ? 'grenzwacht-test' : D.SPEICHER_SCHLUESSEL;
const $ = id => document.getElementById(id);
const log = (...a) => console.info('[Grenzwacht]', ...a);

/* ================= Module laden (jedes einzeln, mit Platzhalter-Rückfall) ================= */

async function ladeModul(pfad, pflicht) {
  try {
    // hängt ein Modul (z. B. wegen eines Fehlers in einem Unter-Modul), nach 15 s Platzhalter nehmen
    const m = await Promise.race([import(pfad), new Promise((_, nein) => setTimeout(() => nein(new Error('Zeitüberschreitung beim Laden')), 15000))]);
    for (const k of pflicht) if (m[k] === undefined) throw new Error('Export fehlt: ' + k);
    // Module dürfen ein Promise „bereit“ exportieren (z. B. nachgeladene Unter-Module); höchstens 8 s warten
    if (m.bereit && typeof m.bereit.then === 'function') {
      await Promise.race([m.bereit.catch(e => console.warn(`[Grenzwacht] ${pfad}: bereit fehlgeschlagen`, e)), new Promise(r => setTimeout(r, 8000))]);
    }
    return { m, echt: true };
  } catch (e) {
    console.warn(`[Grenzwacht] ${pfad} nicht nutzbar – nehme Platzhalter.`, e);
    return { m: P, echt: false };
  }
}
const [V, G, U] = await Promise.all([
  ladeModul('./verteidiger.js', ['SCHUETZEN', 'erzeugeSchuetze', 'erzeugeTurm', 'erzeugePfeil']),
  ladeModul('./gegner.js', ['GEGNER', 'erzeugeGegner']),
  ladeModul('./umgebung.js', ['erzeugeUmgebung']),
]);
const MODULE = { verteidiger: V.echt ? 'echt' : 'platzhalter', gegner: G.echt ? 'echt' : 'platzhalter', umgebung: U.echt ? 'echt' : 'platzhalter' };
log('Module:', MODULE);

const gewarnt = new Set();
function warnEinmal(schluessel, e) {
  if (gewarnt.has(schluessel)) return;
  gewarnt.add(schluessel);
  console.warn(`[Grenzwacht] Fehler bei ${schluessel} – nehme Platzhalter.`, e);
}

// Schützen-Liste (Namen) – nur übernehmen, wenn sie vollständig ist
const SCHUETZEN = (Array.isArray(V.m.SCHUETZEN) && V.m.SCHUETZEN.length === 9 && V.m.SCHUETZEN.every((s, i) => s && s.id === D.STUFEN[i].id))
  ? V.m.SCHUETZEN : P.SCHUETZEN;
const schuetzenName = i => (SCHUETZEN[i] && SCHUETZEN[i].name) || P.SCHUETZEN[i].name;

// Gegner-Werte: Grundwerte aus gegner.js (falls gültig), sonst aus dem Platzhalter
const GEGNER = new Map();
for (const p of P.GEGNER) {
  const e = (Array.isArray(G.m.GEGNER) && G.m.GEGNER.find(g => g && g.id === p.id)) || {};
  const zahlOk = (v, min, max) => (typeof v === 'number' && isFinite(v) && v > 0) ? Math.min(max, Math.max(min, v)) : null;
  GEGNER.set(p.id, {
    ...p,
    name: typeof e.name === 'string' ? e.name : p.name,
    leben: zahlOk(e.leben, 0.3, 400) ?? p.leben,
    tempo: zahlOk(e.tempo, 0.35, 2.5) ?? p.tempo,
    gold: zahlOk(e.gold, 0.5, 300) ?? p.gold,
    groesse: zahlOk(e.groesse, 0.4, 4) ?? p.groesse,
    boss: p.boss || !!e.boss,
  });
}

function schuetzeErzeugen(id) {
  if (V.echt) try {
    const s = V.m.erzeugeSchuetze(id);
    if (s && s.gruppe && s.bogenspitze && typeof s.update === 'function') return s;
    throw new Error('ungültiges Objekt');
  } catch (e) { warnEinmal('erzeugeSchuetze(' + id + ')', e); }
  return P.erzeugeSchuetze(id);
}
function turmErzeugen(volk, stufe) {
  if (V.echt) try {
    const t = V.m.erzeugeTurm(volk, stufe);
    if (t && t.isObject3D) { if (!(t.userData.hoehe > 0)) t.userData.hoehe = 1.5; return t; }
    throw new Error('ungültiges Objekt');
  } catch (e) { warnEinmal(`erzeugeTurm(${volk}, ${stufe})`, e); }
  return P.erzeugeTurm(volk, stufe);
}
function pfeilErzeugen(volk) {
  if (V.echt) try {
    const p = V.m.erzeugePfeil(volk);
    if (p && p.isObject3D) return p;
    throw new Error('ungültiges Objekt');
  } catch (e) { warnEinmal(`erzeugePfeil(${volk})`, e); }
  return P.erzeugePfeil(volk);
}
function gegnerErzeugen(id) {
  if (G.echt) try {
    const g = G.m.erzeugeGegner(id);
    if (g && g.gruppe && typeof g.update === 'function') { if (!(g.hoehe > 0)) g.hoehe = GEGNER.get(id).groesse; return g; }
    throw new Error('ungültiges Objekt');
  } catch (e) { warnEinmal('erzeugeGegner(' + id + ')', e); }
  return P.erzeugeGegner(id);
}
// Update einer Figur, die kaputt sein könnte: bei Fehler einmal warnen und fortan nicht mehr aufrufen
function sicherUpdate(obj, dt, z, name) {
  if (obj.__kaputt) return z.modus === 'sterben' ? (obj.__tot = (obj.__tot || 0) + dt) > 0.6 : false;
  try { return obj.update(dt, z); } catch (e) { obj.__kaputt = true; warnEinmal('update ' + name, e); return false; }
}

/* ================= Renderer, Szene, Kamera ================= */

const canvas = $('szene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

let umgebung;
try {
  if (!U.echt) throw new Error('Platzhalter');
  umgebung = U.m.erzeugeUmgebung(renderer);
  if (!umgebung || !umgebung.szene || !umgebung.szene.isScene) throw new Error('ungültige Umgebung');
} catch (e) {
  if (U.echt) { warnEinmal('erzeugeUmgebung', e); MODULE.umgebung = 'platzhalter'; }
  umgebung = P.erzeugeUmgebung(renderer);
}
const szene = umgebung.szene;
const bodenHoehe = (x, z) => { try { const y = umgebung.bodenHoehe ? umgebung.bodenHoehe(x, z) : 0; return isFinite(y) ? y : 0; } catch { return 0; } };

// Schatten nur von der stärksten gerichteten Lichtquelle, Map-Größe begrenzen
{
  const lichter = [];
  szene.traverse(o => { if (o.isLight && o.castShadow) lichter.push(o); });
  lichter.sort((a, b) => (b.isDirectionalLight - a.isDirectionalLight) || (b.intensity - a.intensity));
  lichter.forEach((l, i) => {
    if (i > 0) l.castShadow = false;
    else if (l.shadow.mapSize.x > 2048) l.shadow.mapSize.set(2048, 2048);
  });
}

const kamera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
const kStart = umgebung.kameraStart || { position: new THREE.Vector3(0, 30, 24), ziel: new THREE.Vector3(0, 0, -4) };
if (kStart.fov > 20 && kStart.fov < 90) { kamera.fov = kStart.fov; kamera.updateProjectionMatrix(); }
const startZiel = new THREE.Vector3().copy(kStart.ziel);
const startKugel = new THREE.Spherical().setFromVector3(new THREE.Vector3().copy(kStart.position).sub(startZiel));
// Standardansicht: nah am unteren Teil des Tals (Tor und erste Türme), damit die Figuren gut zu sehen sind.
// Die Startkamera der Umgebung dient als „Übersicht“ (Knopf) und als äußerste Zoomstufe.
const NAH_ABSTAND = Math.min(startKugel.radius, 16);
// Ziel liegt etwas vor dem Tor im Tal, damit die Kamera über die Burgmauer blickt.
const nahZiel = new THREE.Vector3((PLAETZE[0][0] + PLAETZE[1][0] + TOR.x) / 3, 0, (PLAETZE[0][1] + PLAETZE[1][1]) / 2);
const kam = {
  ziel: nahZiel.clone(), abstand: NAH_ABSTAND, azimut: startKugel.theta,       // Sollwerte
  istZiel: nahZiel.clone(), istAbstand: NAH_ABSTAND, istAzimut: startKugel.theta, // geglättet
};
function kameraBegrenzen() {
  kam.ziel.x = THREE.MathUtils.clamp(kam.ziel.x, FELD.minX + 3, FELD.maxX - 3);
  kam.ziel.z = THREE.MathUtils.clamp(kam.ziel.z, FELD.minZ + 5, FELD.maxZ - 2);
  kam.abstand = THREE.MathUtils.clamp(kam.abstand, Math.min(7, NAH_ABSTAND), startKugel.radius * 1.15);
  kam.azimut = THREE.MathUtils.clamp(kam.azimut, startKugel.theta - 0.7, startKugel.theta + 0.7);
}
const kugel = new THREE.Spherical();
function kameraSetzen(dt) {
  const k = dt === undefined ? 1 : 1 - Math.exp(-dt * 12);
  kam.istZiel.lerp(kam.ziel, k);
  kam.istAbstand += (kam.abstand - kam.istAbstand) * k;
  kam.istAzimut += (kam.azimut - kam.istAzimut) * k;
  // Nah etwas steiler von oben schauen; die Kamera darf weder in der Burg (hinter dem Tor) noch im Gelände stecken.
  const nah = THREE.MathUtils.clamp((NAH_ABSTAND - kam.istAbstand) / NAH_ABSTAND, 0, 1);
  let phi = THREE.MathUtils.clamp(startKugel.phi - 0.1 - nah * 0.15, 0.15, 1.3);
  for (let n = 0; n < 14; n++) {
    kugel.set(kam.istAbstand, phi, kam.istAzimut);
    kamera.position.setFromSpherical(kugel).add(kam.istZiel);
    const p = kamera.position;
    const minY = (p.z > TOR.z - 3.5 ? 9 : 2.5) + bodenHoehe(p.x, p.z);
    if (p.y >= minY || phi <= 0.2) break;
    phi -= 0.06;
  }
  kamera.lookAt(kam.istZiel);
}
kameraSetzen();

function groesseAnpassen() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  kamera.aspect = innerWidth / innerHeight;
  kamera.updateProjectionMatrix();
}
addEventListener('resize', groesseAnpassen);

/* ================= Weg ================= */

const kurve = new THREE.CatmullRomCurve3(WEG.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const WEG_LAENGE = kurve.getLength();
const WEG_N = 800;
const wegPunkte = new Float32Array((WEG_N + 1) * 4); // x, z, tx, tz
for (let i = 0; i <= WEG_N; i++) {
  const u = i / WEG_N, p = kurve.getPointAt(u), t = kurve.getTangentAt(u);
  wegPunkte.set([p.x, p.z, t.x, t.z], i * 4);
}
// Punkt auf dem Weg bei Strecke s, seitlich versetzt; schreibt in out = {x, z, tx, tz}
function wegPunkt(s, versatz, out) {
  const f = THREE.MathUtils.clamp(s / WEG_LAENGE, 0, 1) * WEG_N;
  const i = Math.min(WEG_N - 1, Math.floor(f)), a = f - i, j = i * 4, k = j + 4;
  const tx = wegPunkte[j + 2] + (wegPunkte[k + 2] - wegPunkte[j + 2]) * a;
  const tz = wegPunkte[j + 3] + (wegPunkte[k + 3] - wegPunkte[j + 3]) * a;
  const l = Math.hypot(tx, tz) || 1;
  out.tx = tx / l; out.tz = tz / l;
  out.x = wegPunkte[j] + (wegPunkte[k] - wegPunkte[j]) * a - out.tz * versatz;
  out.z = wegPunkte[j + 1] + (wegPunkte[k + 1] - wegPunkte[j + 1]) * a + out.tx * versatz;
  return out;
}
function naechsterWegPunkt(x, z) {
  let best = 1e9, bx = 0, bz = 0;
  for (let i = 0; i <= WEG_N; i += 4) {
    const dx = wegPunkte[i * 4] - x, dz = wegPunkte[i * 4 + 1] - z, d = dx * dx + dz * dz;
    if (d < best) { best = d; bx = wegPunkte[i * 4]; bz = wegPunkte[i * 4 + 1]; }
  }
  return { x: bx, z: bz };
}

/* ================= Effekte: Partikel, Glanz, Lebensbalken, Zahlen ================= */

const TEILCHEN_MAX = 700;
const teilchen = (() => {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(TEILCHEN_MAX * 3), farbe = new Float32Array(TEILCHEN_MAX * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(farbe, 3).setUsage(THREE.DynamicDrawUsage));
  const punkte = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  punkte.frustumCulled = false; punkte.renderOrder = 5;
  szene.add(punkte);
  const v = new Float32Array(TEILCHEN_MAX * 3), leben = new Float32Array(TEILCHEN_MAX), dauer = new Float32Array(TEILCHEN_MAX);
  const basis = new Float32Array(TEILCHEN_MAX * 3), schwer = new Float32Array(TEILCHEN_MAX);
  let naechster = 0;
  pos.fill(0); for (let i = 0; i < TEILCHEN_MAX; i++) pos[i * 3 + 1] = -100;
  const c = new THREE.Color();
  return {
    // Funken an Position p
    spruehen(p, hex, anzahl, tempo = 2, lebensdauer = 0.5, schwerkraft = 6, hoch = 0.5) {
      c.set(hex);
      for (let n = 0; n < anzahl; n++) {
        const i = naechster; naechster = (naechster + 1) % TEILCHEN_MAX;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        const a = Math.random() * Math.PI * 2, r = Math.random() * tempo;
        v[i * 3] = Math.cos(a) * r; v[i * 3 + 1] = (Math.random() * 0.8 + hoch) * tempo; v[i * 3 + 2] = Math.sin(a) * r;
        leben[i] = dauer[i] = lebensdauer * (0.6 + Math.random() * 0.6);
        schwer[i] = schwerkraft;
        const hell = 0.8 + Math.random() * 0.4;
        basis[i * 3] = c.r * hell; basis[i * 3 + 1] = c.g * hell; basis[i * 3 + 2] = c.b * hell;
      }
    },
    update(dt) {
      for (let i = 0; i < TEILCHEN_MAX; i++) {
        if (leben[i] <= 0) continue;
        leben[i] -= dt;
        if (leben[i] <= 0) { pos[i * 3 + 1] = -100; farbe[i * 3] = farbe[i * 3 + 1] = farbe[i * 3 + 2] = 0; continue; }
        v[i * 3 + 1] -= schwer[i] * dt;
        pos[i * 3] += v[i * 3] * dt; pos[i * 3 + 1] += v[i * 3 + 1] * dt; pos[i * 3 + 2] += v[i * 3 + 2] * dt;
        const f = leben[i] / dauer[i];
        farbe[i * 3] = basis[i * 3] * f; farbe[i * 3 + 1] = basis[i * 3 + 1] * f; farbe[i * 3 + 2] = basis[i * 3 + 2] * f;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
  };
})();

function leinwandTextur(groesse, malen) {
  const c = document.createElement('canvas'); c.width = c.height = groesse;
  malen(c.getContext('2d'), groesse);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glanzTextur = leinwandTextur(128, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, '#ffffffff'); r.addColorStop(0.25, '#ffe9a8cc'); r.addColorStop(1, '#ffd06000');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
const plusTextur = leinwandTextur(128, (g, s) => {
  g.fillStyle = '#14110dd8'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.44, 0, Math.PI * 2); g.fill();
  g.lineWidth = s * 0.06; g.strokeStyle = '#f0c35a'; g.stroke();
  g.fillStyle = '#f0c35a'; g.fillRect(s * 0.27, s * 0.45, s * 0.46, s * 0.1); g.fillRect(s * 0.45, s * 0.27, s * 0.1, s * 0.46);
});
const pfeilHochTextur = leinwandTextur(128, (g, s) => {
  g.fillStyle = '#14110dd0'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2); g.fill();
  g.lineWidth = s * 0.05; g.strokeStyle = '#7cc46a'; g.stroke();
  g.fillStyle = '#9be38a'; g.beginPath(); g.moveTo(s / 2, s * 0.2); g.lineTo(s * 0.76, s * 0.52); g.lineTo(s * 0.6, s * 0.52);
  g.lineTo(s * 0.6, s * 0.78); g.lineTo(s * 0.4, s * 0.78); g.lineTo(s * 0.4, s * 0.52); g.lineTo(s * 0.24, s * 0.52); g.closePath(); g.fill();
});

const glanze = [];
function glanz(p, hex = 0xffe0a0, groesse = 3, dauer = 0.6) {
  let s = glanze.find(g => !g.aktiv);
  if (!s) {
    s = { sprite: new THREE.Sprite(new THREE.SpriteMaterial({ map: glanzTextur, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })) };
    s.sprite.renderOrder = 6; szene.add(s.sprite); glanze.push(s);
  }
  s.aktiv = true; s.t = 0; s.dauer = dauer; s.groesse = groesse;
  s.sprite.material.color.set(hex); s.sprite.position.copy(p); s.sprite.visible = true;
}
function glanzUpdate(dt) {
  for (const s of glanze) {
    if (!s.aktiv) continue;
    s.t += dt; const f = s.t / s.dauer;
    if (f >= 1) { s.aktiv = false; s.sprite.visible = false; continue; }
    s.sprite.scale.setScalar(s.groesse * (0.4 + f * 0.8));
    s.sprite.material.opacity = 1 - f;
  }
}

// Lebensbalken: zwei InstancedMeshes (Hintergrund, Füllung) für alle Gegner
const BALKEN_MAX = 80;
const balkenGeo = new THREE.PlaneGeometry(1, 1);
const balkenHG = new THREE.InstancedMesh(balkenGeo, new THREE.MeshBasicMaterial({ color: 0x120c08, transparent: true, opacity: 0.8, depthWrite: false }), BALKEN_MAX);
const balkenFuell = new THREE.InstancedMesh(balkenGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false }), BALKEN_MAX);
for (const b of [balkenHG, balkenFuell]) { b.frustumCulled = false; b.count = 0; b.renderOrder = 7; szene.add(b); }
balkenFuell.setColorAt(0, new THREE.Color(1, 1, 1));

// Schadenszahlen als DOM-Elemente (Pool, sparsam)
const zahlenEbene = $('zahlen');
const zahlen = [];
const ZAHLEN_MAX = 10;
function zahlZeigen(p, text, art = '') {
  if (dokumentVersteckt) return;
  let z = zahlen.find(z => !z.aktiv);
  if (!z) {
    if (zahlen.length >= ZAHLEN_MAX) return; // Bildschirm nicht vollmachen
    z = { el: document.createElement('div'), pos: new THREE.Vector3() };
    zahlenEbene.appendChild(z.el); zahlen.push(z);
  }
  z.aktiv = true; z.t = 0; z.dauer = art === 'krit' ? 1.0 : 0.75; z.pos.copy(p);
  z.versatz = (Math.random() - 0.5) * 24;
  z.el.className = 'zahl ' + art; z.el.textContent = text; z.el.style.display = '';
}
const proj = new THREE.Vector3();
function zahlenUpdate(dt) {
  for (const z of zahlen) {
    if (!z.aktiv) continue;
    z.t += dt;
    if (z.t >= z.dauer) { z.aktiv = false; z.el.style.display = 'none'; continue; }
    proj.copy(z.pos).project(kamera);
    if (proj.z > 1) { z.el.style.opacity = 0; continue; }
    const x = (proj.x + 1) / 2 * innerWidth + z.versatz, y = (1 - proj.y) / 2 * innerHeight - z.t * 40;
    z.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${z.t < 0.1 ? 0.7 + z.t * 3 : 1})`;
    z.el.style.opacity = String(Math.min(1, (z.dauer - z.t) * 4));
  }
}

/* ================= Spielzustand ================= */

const Z = {
  welle: 1, besteWelle: 1, gold: 0, tor: D.TOR_FESTIGKEIT, tempo: 1, kills: 0,
  tuerme: [0],              // tuerme[i] = Stufen-Index (0..8) auf Platz i, null = leer
  goldProMinute: 0, goldGesamt: 0, spielZeit: 0,
};

let pausiert = false;
const gegner = [];         // lebende und sterbende Gegner
const tuerme = [];         // Laufzeit-Objekte je Platz
const pfeile = [];         // aktive Pfeile
const pfeilPool = { mensch: [], zwerg: [], elb: [] };
const welle = { phase: 'pause', timer: 2, schlange: [], spawnTimer: 0, gesamt: 0, erledigt: 0 };

/* ---------- Plätze: Markierungen und Trefferflächen ---------- */

const trefferMat = new THREE.MeshBasicMaterial({ visible: false });
const trefferGeo = new THREE.CylinderGeometry(1.3, 1.3, 4, 8);
const ringGeo = new THREE.RingGeometry(1.05, 1.28, 40);
const ringMatFrei = new THREE.MeshBasicMaterial({ color: 0xf0c35a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
const ringMatZu = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide });
const ringMatWahl = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
const plaetze = PLAETZE.map(([x, z], i) => {
  const y = bodenHoehe(x, z);
  const treffer = new THREE.Mesh(trefferGeo, trefferMat);
  treffer.position.set(x, y + 1.5, z); treffer.userData.platz = i;
  szene.add(treffer);
  const ring = new THREE.Mesh(ringGeo, ringMatZu);
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.1, z); ring.renderOrder = 2;
  szene.add(ring);
  const plus = new THREE.Sprite(new THREE.SpriteMaterial({ map: plusTextur, transparent: true, depthWrite: false }));
  plus.scale.setScalar(1.1); plus.position.set(x, y + 1.3, z); plus.visible = false; plus.renderOrder = 8;
  szene.add(plus);
  const hoch = new THREE.Sprite(new THREE.SpriteMaterial({ map: pfeilHochTextur, transparent: true, depthWrite: false }));
  hoch.scale.setScalar(0.6); hoch.visible = false; hoch.renderOrder = 8;
  szene.add(hoch);
  const wp = naechsterWegPunkt(x, z);
  return { i, x, y, z, treffer, ring, plus, hoch, blick: Math.atan2(wp.x - x, wp.z - z) };
});
const trefferKoerper = plaetze.map(p => p.treffer);

const wahlRing = new THREE.Mesh(ringGeo, ringMatWahl);
wahlRing.rotation.x = -Math.PI / 2; wahlRing.visible = false; wahlRing.renderOrder = 3;
szene.add(wahlRing);
const reichweiteRing = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 96),
  new THREE.MeshBasicMaterial({ color: 0x9fd7ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
reichweiteRing.rotation.x = -Math.PI / 2; reichweiteRing.visible = false; reichweiteRing.renderOrder = 3;
szene.add(reichweiteRing);
const reichweiteFlaeche = new THREE.Mesh(new THREE.CircleGeometry(1, 64),
  new THREE.MeshBasicMaterial({ color: 0x9fd7ff, transparent: true, opacity: 0.08, depthWrite: false }));
reichweiteFlaeche.rotation.x = -Math.PI / 2; reichweiteFlaeche.visible = false; reichweiteFlaeche.renderOrder = 2;
szene.add(reichweiteFlaeche);

const naechsterPlatz = () => { const i = Z.tuerme.findIndex(t => t === null || t === undefined); return i < 0 ? (Z.tuerme.length < PLAETZE.length ? Z.tuerme.length : -1) : i; };
const anzahlTuerme = () => Z.tuerme.filter(t => t !== null && t !== undefined).length;

/* ---------- Türme ---------- */

function schattenAn(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); }

function turmModellSetzen(i, mitEffekt) {
  const stufe = Z.tuerme[i];
  const pl = plaetze[i];
  let t = tuerme[i];
  if (!t) {
    t = tuerme[i] = { platz: i, halter: new THREE.Group(), cooldown: Math.random() * 0.5, schuss: null, zielWinkel: pl.blick, modell: null, schuetze: null, pop: 1 };
    t.halter.position.set(pl.x, pl.y, pl.z);
    szene.add(t.halter);
  }
  if (t.modell) t.halter.remove(t.modell);
  if (t.schuetze) t.halter.remove(t.schuetze.gruppe);
  const info = D.STUFEN[stufe];
  t.stufe = stufe;
  t.modell = turmErzeugen(info.volk, info.stufe);
  t.modell.rotation.y = pl.blick;
  schattenAn(t.modell);
  t.halter.add(t.modell);
  t.schuetze = schuetzeErzeugen(info.id);
  t.schuetze.gruppe.position.y = t.modell.userData.hoehe;
  t.schuetze.gruppe.rotation.y = pl.blick;
  schattenAn(t.schuetze.gruppe);
  t.halter.add(t.schuetze.gruppe);
  t.schuss = null;
  t.spitze = new THREE.Vector3();
  pl.hoch.position.set(pl.x, pl.y + t.modell.userData.hoehe + 1.45, pl.z);
  if (mitEffekt) {
    t.pop = 0;
    const oben = new THREE.Vector3(pl.x, pl.y + t.modell.userData.hoehe + 0.5, pl.z);
    const farbe = info.volk === 'elb' ? 0xa8e0ff : info.volk === 'zwerg' ? 0xffb060 : 0xffe0a0;
    const gross = info.stufe === 1 && stufe > 0;
    glanz(oben, farbe, gross ? 6 : 3.5, gross ? 0.9 : 0.6);
    teilchen.spruehen(oben, farbe, gross ? 90 : 45, gross ? 3.2 : 2.2, gross ? 1.1 : 0.8, 3, 0.8);
    teilchen.spruehen(new THREE.Vector3(pl.x, pl.y + 0.2, pl.z), 0xd8c8a0, 25, 1.6, 0.6, 2, 0.2);
  }
}

function turmEntfernenAlle() {
  for (const t of tuerme) if (t) szene.remove(t.halter);
  tuerme.length = 0;
}

function verbesserungsKosten(i) {
  const s = Z.tuerme[i];
  return s < D.STUFEN.length - 1 ? D.STUFEN[s + 1].kosten : Infinity;
}

function turmBauen(i) {
  if (i !== naechsterPlatz()) return false;
  const k = D.platzKosten(anzahlTuerme());
  if (Z.gold < k) return false;
  Z.gold -= k; Z.tuerme[i] = 0;
  turmModellSetzen(i, true);
  speichernBald();
  return true;
}
function turmVerbessern(i) {
  const s = Z.tuerme[i];
  if (s === null || s === undefined || s >= D.STUFEN.length - 1) return false;
  const k = verbesserungsKosten(i);
  if (Z.gold < k) return false;
  Z.gold -= k; Z.tuerme[i] = s + 1;
  turmModellSetzen(i, true);
  const neu = D.STUFEN[s + 1];
  if (neu.stufe === 1) meldung(`${D.VOLK_NAME[neu.volk]} übernehmen!`, `${schuetzenName(s + 1)} bezieht Turm ${i + 1}`);
  speichernBald();
  return true;
}

/* ---------- Gegner ---------- */

const tmpWeg = { x: 0, z: 0, tx: 0, tz: 1 };
function gegnerErschaffen(id) {
  const info = GEGNER.get(id) || GEGNER.get('ork_spaeher');
  const obj = gegnerErzeugen(info.id);
  const g = {
    info, obj, s: 0,
    versatz: (Math.random() - 0.5) * WEG_BREITE * 0.5, wellig: Math.random() * 6,
    maxLeben: D.lebenInWelle(info.leben, Z.welle), leben: 0, ausstehend: 0,
    tempo: info.tempo * D.LAUF_FAKTOR * (0.92 + Math.random() * 0.16),
    gold: D.goldInWelle(info.gold, Z.welle),
    zustand: 'laeuft', modus: 'laufen', trefferZeit: 0, zeit: 0, winkel: 0,
    pos: new THREE.Vector3(),
  };
  g.leben = g.maxLeben;
  wegPunkt(0, g.versatz, tmpWeg);
  g.winkel = Math.atan2(tmpWeg.tx, tmpWeg.tz);
  g.pos.set(tmpWeg.x, bodenHoehe(tmpWeg.x, tmpWeg.z), tmpWeg.z);
  obj.gruppe.position.copy(g.pos);
  obj.gruppe.rotation.y = g.winkel;
  szene.add(obj.gruppe);
  gegner.push(g);
  return g;
}

function gegnerEntfernen(g) {
  szene.remove(g.obj.gruppe);
  const i = gegner.indexOf(g); if (i >= 0) gegner.splice(i, 1);
}

function schadenZufuegen(g, schaden, krit, punkt) {
  if (g.zustand !== 'laeuft') return;
  g.leben -= schaden;
  if (krit || Math.random() < 0.5 || g.info.boss) zahlZeigen(punkt, D.zahl(schaden) + (krit ? '!' : ''), krit ? 'krit' : '');
  if (g.leben <= 0) {
    g.leben = 0; g.zustand = 'stirbt'; g.modus = 'sterben'; g.zeit = 0;
    goldBekommen(g.gold);
    Z.kills++; welle.erledigt++;
    const oben = g.pos.clone(); oben.y += g.obj.hoehe * 0.6;
    zahlZeigen(oben.clone().setY(oben.y + 0.4), '+' + D.zahl(g.gold), 'gold');
    teilchen.spruehen(oben, g.info.art === 'troll' ? 0x9a8a70 : 0x6a7a3a, g.info.boss ? 60 : 14, 1.6, 0.6, 5, 0.3);
    if (g.info.boss) { glanz(oben, 0xffc060, 7, 1.2); meldung('Häuptling besiegt!', `+${D.zahl(g.gold)} Gold`); }
  } else {
    g.modus = 'treffer'; g.trefferZeit = 0.15;
  }
}

function goldBekommen(n) { Z.gold += n; Z.goldGesamt += n; }

function torErreicht(g) {
  g.zustand = 'am_tor'; g.modus = 'jubeln'; g.zeit = 0;
  welle.erledigt++;
  Z.tor = Math.max(0, Z.tor - D.torSchaden(g.info));
  const torP = new THREE.Vector3(TOR.x, bodenHoehe(TOR.x, TOR.z) + 1.2, TOR.z);
  teilchen.spruehen(torP, 0xff5a3a, 18, 2, 0.6, 4, 0.4);
  hud.torWackeln = 0.4;
  if (Z.tor <= 0) torGefallen();
}

function torGefallen() {
  const alt = Z.welle;
  Z.welle = Math.max(1, Z.welle - D.RUECKSCHRITT);
  Z.tor = D.TOR_FESTIGKEIT;
  for (const g of [...gegner]) if (g.zustand === 'laeuft') { g.zustand = 'stirbt'; g.modus = 'sterben'; g.zeit = 0; }
  welle.phase = 'pause'; welle.timer = 5; welle.schlange = [];
  meldung('Das Tor ist gefallen!', alt === Z.welle ? 'Die Wachen sammeln sich neu. Das Tor ist repariert.' :
    `Die Wachen ziehen sich zurück – weiter bei Welle ${Z.welle}. Verbessere deine Türme!`, true, 3.5);
  speichernBald();
}

/* ---------- Wellen ---------- */

function welleStarten() {
  const liste = D.welleZusammensetzung(Z.welle);
  welle.phase = 'kampf'; welle.schlange = liste; welle.spawnTimer = 0; welle.gesamt = liste.length; welle.erledigt = 0;
  if (D.istBossWelle(Z.welle)) meldung(`Welle ${Z.welle}`, `${GEGNER.get('troll_haeuptling').name} naht!`, true, 2.6);
  else if (Z.welle === 1 || Z.welle % 5 === 0) meldung(`Welle ${Z.welle}`, '', false, 1.6);
}

function welleLogik(dt) {
  if (welle.phase === 'pause') {
    welle.timer -= dt;
    if (welle.timer <= 0) welleStarten();
    return;
  }
  if (welle.schlange.length) {
    welle.spawnTimer -= dt;
    while (welle.schlange.length && welle.spawnTimer <= 0) {
      const e = welle.schlange.shift();
      gegnerErschaffen(e.id);
      if (welle.schlange.length) welle.spawnTimer += welle.schlange[0].nach;
    }
  } else if (!gegner.some(g => g.zustand === 'laeuft')) {
    const bonus = D.wellenBonus(Z.welle);
    goldBekommen(bonus);
    Z.welle++;
    if (Z.welle > Z.besteWelle) {
      Z.besteWelle = Z.welle;
      if (Z.besteWelle === D.TEMPO_3_AB_WELLE) meldung('3× Tempo freigeschaltet', 'Tippe oben rechts auf das Tempo.');
    }
    welle.phase = 'pause'; welle.timer = TEST ? 1 : D.WELLEN_PAUSE;
    speichernBald();
  }
}

/* ---------- Bewegung der Gegner ---------- */

function gegnerLogik(dt) {
  for (let n = gegner.length - 1; n >= 0; n--) {
    const g = gegner[n];
    g.zeit += dt;
    if (g.zustand === 'laeuft') {
      if (g.trefferZeit > 0) { g.trefferZeit -= dt; if (g.trefferZeit <= 0) g.modus = 'laufen'; }
      g.s += g.tempo * dt * (g.modus === 'treffer' ? 0.7 : 1);
      if (g.s >= WEG_LAENGE - 0.2) { torErreicht(g); continue; }
      const v = g.versatz + Math.sin(g.s * 0.35 + g.wellig) * 0.12;
      wegPunkt(g.s, v, tmpWeg);
      g.pos.set(tmpWeg.x, bodenHoehe(tmpWeg.x, tmpWeg.z), tmpWeg.z);
      g.zielWinkel = Math.atan2(tmpWeg.tx, tmpWeg.tz);
    }
  }
}

/* ---------- Schießen ---------- */

const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
function zielSuchen(t, reichweite) {
  const pl = plaetze[t.platz];
  let best = null, bestS = -1;
  const r2 = reichweite * reichweite;
  for (const g of gegner) {
    if (g.zustand !== 'laeuft' || g.leben - g.ausstehend <= 0) continue;
    const dx = g.pos.x - pl.x, dz = g.pos.z - pl.z;
    if (dx * dx + dz * dz <= r2 && g.s > bestS) { best = g; bestS = g.s; }
  }
  return best;
}

function turmLogik(dt) {
  for (const t of tuerme) {
    if (!t) continue;
    const st = D.STUFEN[t.stufe];
    t.cooldown -= dt;
    const pl = plaetze[t.platz];
    if (t.schuss) {
      const s = t.schuss;
      s.t += dt / s.dauer;
      const g = s.ziel;
      if (g && g.zustand === 'laeuft') t.zielWinkel = Math.atan2(g.pos.x - pl.x, g.pos.z - pl.z);
      if (!s.abgefeuert && s.t >= 0.7) {
        s.abgefeuert = true;
        let ziel = (g && g.zustand === 'laeuft') ? g : zielSuchen(t, st.reichweite);
        if (ziel) abfeuern(t, ziel, st);
      }
      if (s.t >= 1) t.schuss = null;
    } else {
      const ziel = zielSuchen(t, st.reichweite);
      if (ziel) {
        t.zielWinkel = Math.atan2(ziel.pos.x - pl.x, ziel.pos.z - pl.z);
        if (t.cooldown <= 0) {
          t.schuss = { t: 0, dauer: Math.min(0.85, 0.85 / st.rate), ziel, abgefeuert: false };
          t.cooldown = 1 / st.rate;
        }
      }
    }
  }
}

function pfeilHolen(volk) {
  const pool = pfeilPool[volk];
  let p = pool.find(p => !p.aktiv);
  if (!p) {
    const obj = pfeilErzeugen(volk);
    obj.traverse(m => { if (m.isMesh) m.castShadow = false; });
    p = { obj, volk, start: new THREE.Vector3(), ende: new THREE.Vector3() };
    pool.push(p); szene.add(obj);
  }
  p.aktiv = true; p.obj.visible = true;
  return p;
}

function abfeuern(t, ziel, st) {
  const sch = t.schuetze;
  try { sch.gruppe.updateWorldMatrix(true, true); sch.bogenspitze.getWorldPosition(t.spitze); }
  catch { t.spitze.set(t.halter.position.x, t.halter.position.y + 2, t.halter.position.z); }
  const start = t.spitze;
  const dist = Math.hypot(ziel.pos.x - start.x, ziel.pos.z - start.z);
  const flug = THREE.MathUtils.clamp(dist / 15, 0.22, 0.65);
  // Ziel vorhersagen: wo ist der Gegner nach der Flugzeit?
  wegPunkt(Math.min(WEG_LAENGE, ziel.s + ziel.tempo * flug), ziel.versatz + Math.sin((ziel.s + ziel.tempo * flug) * 0.35 + ziel.wellig) * 0.12, tmpWeg);
  const krit = Math.random() < st.krit;
  const schaden = Math.round(st.schaden * (krit ? st.kritFaktor : 1) * (0.9 + Math.random() * 0.2));
  ziel.ausstehend += schaden;
  const p = pfeilHolen(st.volk);
  p.start.copy(start);
  p.ende.set(tmpWeg.x, bodenHoehe(tmpWeg.x, tmpWeg.z) + ziel.obj.hoehe * 0.55, tmpWeg.z);
  p.t = 0; p.dauer = flug; p.bogen = 0.25 + dist * 0.07; p.ziel = ziel; p.schaden = schaden; p.krit = krit;
  pfeile.push(p);
  pfeilSetzen(p, 0);
}

function pfeilSetzen(p, u) {
  const o = p.obj;
  o.position.lerpVectors(p.start, p.ende, u);
  o.position.y += p.bogen * 4 * u * (1 - u);
  tmpV2.subVectors(p.ende, p.start);
  tmpV2.y += p.bogen * 4 * (1 - 2 * u);
  tmpV.copy(o.position).add(tmpV2);
  o.lookAt(tmpV);
}

function pfeilLogik(dt) {
  for (let i = pfeile.length - 1; i >= 0; i--) {
    const p = pfeile[i];
    p.t += dt;
    const u = Math.min(1, p.t / p.dauer);
    pfeilSetzen(p, u);
    if (u >= 1) {
      const g = p.ziel;
      g.ausstehend = Math.max(0, g.ausstehend - p.schaden);
      const farbe = p.volk === 'elb' ? 0xbfe8ff : p.volk === 'zwerg' ? 0xffa040 : 0xffe0a0;
      if (g.zustand === 'laeuft' && g.pos.distanceTo(tmpV.set(p.ende.x, g.pos.y, p.ende.z)) < 1.6) {
        teilchen.spruehen(p.obj.position, p.krit ? 0xffd040 : farbe, p.krit ? 14 : 6, 1.4, 0.35, 4, 0.4);
        schadenZufuegen(g, p.schaden, p.krit, p.obj.position);
      } else {
        teilchen.spruehen(p.obj.position, 0xb09a70, 4, 0.8, 0.3, 4, 0.3);
      }
      p.aktiv = false; p.obj.visible = false;
      pfeile.splice(i, 1);
    }
  }
}

/* ================= Darstellung je Frame ================= */

const balkenM = new THREE.Matrix4(), balkenQ = new THREE.Quaternion(), balkenS = new THREE.Vector3(), balkenP = new THREE.Vector3();
const kameraRechts = new THREE.Vector3();
const balkenFarbe = new THREE.Color();
function figurenUpdate(dt) {
  let nBalken = 0;
  balkenQ.copy(kamera.quaternion);
  kameraRechts.set(1, 0, 0).applyQuaternion(kamera.quaternion);
  for (let n = gegner.length - 1; n >= 0; n--) {
    const g = gegner[n];
    const gr = g.obj.gruppe;
    if (g.zustand === 'laeuft') {
      gr.position.copy(g.pos);
      let d = g.zielWinkel - g.winkel; d = Math.atan2(Math.sin(d), Math.cos(d));
      g.winkel += d * Math.min(1, dt * 8);
      gr.rotation.y = g.winkel;
    }
    const fertig = sicherUpdate(g.obj, dt, { modus: g.modus, tempo: g.tempo, zeit: g.zeit }, g.info.id);
    if (g.zustand === 'stirbt' && (fertig === true || g.zeit > 3.5)) { gegnerEntfernen(g); continue; }
    if (g.zustand === 'am_tor') {
      if (g.zeit > 0.7) gr.scale.setScalar(Math.max(0.01, 1 - (g.zeit - 0.7) * 3));
      if (g.zeit > 1.05) { gegnerEntfernen(g); continue; }
    }
    // Lebensbalken nur bei verletzten, lebenden Gegnern
    if (g.zustand === 'laeuft' && g.leben < g.maxLeben && nBalken < BALKEN_MAX) {
      const f = g.leben / g.maxLeben;
      const breite = g.info.boss ? 1.6 : g.info.art === 'troll' ? 1.0 : 0.6;
      balkenP.copy(g.pos); balkenP.y += g.obj.hoehe + 0.22;
      balkenS.set(breite + 0.06, 0.12, 1);
      balkenM.compose(balkenP, balkenQ, balkenS); balkenHG.setMatrixAt(nBalken, balkenM);
      balkenP.addScaledVector(kameraRechts, -breite * (1 - f) / 2);
      balkenS.set(Math.max(0.001, breite * f), 0.07, 1);
      balkenM.compose(balkenP, balkenQ, balkenS); balkenFuell.setMatrixAt(nBalken, balkenM);
      balkenFarbe.setHSL(f * 0.3, 0.85, 0.5); balkenFuell.setColorAt(nBalken, balkenFarbe);
      nBalken++;
    }
  }
  balkenHG.count = balkenFuell.count = nBalken;
  balkenHG.instanceMatrix.needsUpdate = balkenFuell.instanceMatrix.needsUpdate = true;
  if (balkenFuell.instanceColor) balkenFuell.instanceColor.needsUpdate = true;

  for (const t of tuerme) {
    if (!t) continue;
    const modus = t.schuss ? 'schiessen' : (zielSuchenSchnell(t) ? 'zielen' : 'ruhe');
    sicherUpdate(t.schuetze, dt, { modus, zielWinkel: t.zielWinkel, fortschritt: t.schuss ? Math.min(1, t.schuss.t) : 0 }, 'Schütze ' + t.stufe);
    if (t.pop < 1) {
      t.pop = Math.min(1, t.pop + dt * 2.2);
      const s = 1 + Math.sin(t.pop * Math.PI) * 0.12 * (1 - t.pop) - (1 - t.pop) * 0.15;
      t.halter.scale.set(s, 1 + (1 - t.pop) * 0.1 - (1 - t.pop) * 0.25 + Math.sin(t.pop * Math.PI) * 0.1, s);
    } else t.halter.scale.set(1, 1, 1);
  }
}
function zielSuchenSchnell(t) {
  // Für die Anzeige reicht: Gibt es überhaupt einen Gegner in Reichweite?
  const pl = plaetze[t.platz], r = D.STUFEN[t.stufe].reichweite, r2 = r * r;
  for (const g of gegner) { if (g.zustand !== 'laeuft') continue; const dx = g.pos.x - pl.x, dz = g.pos.z - pl.z; if (dx * dx + dz * dz <= r2) return true; }
  return false;
}

let markierZeit = 0;
function markierungenUpdate(dt) {
  markierZeit += dt;
  const frei = naechsterPlatz();
  const preis = frei >= 0 ? D.platzKosten(anzahlTuerme()) : Infinity;
  for (const pl of plaetze) {
    const belegt = Z.tuerme[pl.i] !== null && Z.tuerme[pl.i] !== undefined;
    pl.ring.visible = !belegt;
    pl.ring.material = pl.i === frei ? ringMatFrei : ringMatZu;
    pl.plus.visible = pl.i === frei;
    if (pl.plus.visible) {
      pl.plus.position.y = pl.y + 1.25 + Math.sin(markierZeit * 2.5) * 0.12;
      pl.plus.material.opacity = Z.gold >= preis ? 1 : 0.55;
    }
    pl.hoch.visible = belegt && Z.tuerme[pl.i] < D.STUFEN.length - 1 && Z.gold >= verbesserungsKosten(pl.i);
    if (pl.hoch.visible) pl.hoch.material.opacity = 0.75 + Math.sin(markierZeit * 4) * 0.25;
  }
  ringMatFrei.opacity = 0.55 + Math.sin(markierZeit * 3) * 0.3;
  if (auswahl !== null) {
    const pl = plaetze[auswahl];
    wahlRing.visible = true; wahlRing.position.set(pl.x, pl.y + 0.12, pl.z);
    wahlRing.scale.setScalar(1.05 + Math.sin(markierZeit * 4) * 0.04);
    const s = Z.tuerme[auswahl];
    const r = s !== null && s !== undefined ? D.STUFEN[s].reichweite : (auswahl === frei ? D.STUFEN[0].reichweite : 0);
    reichweiteRing.visible = reichweiteFlaeche.visible = r > 0;
    reichweiteRing.position.set(pl.x, pl.y + 0.14, pl.z); reichweiteRing.scale.setScalar(r);
    reichweiteFlaeche.position.set(pl.x, pl.y + 0.13, pl.z); reichweiteFlaeche.scale.setScalar(r);
  } else wahlRing.visible = reichweiteRing.visible = reichweiteFlaeche.visible = false;
}

/* ================= Oberfläche ================= */

const hud = { welle: $('welle').querySelector('b'), gold: $('gold').querySelector('b'), tor: $('tor').querySelector('b'),
  tempo: $('tempo'), balken: $('fortschritt').firstElementChild, ansage: $('ansage'), cache: {}, torWackeln: 0 };
function setzeText(el, schluessel, text) { if (hud.cache[schluessel] !== text) { hud.cache[schluessel] = text; el.textContent = text; } }
function hudUpdate(dt) {
  setzeText(hud.welle, 'w', String(Z.welle));
  setzeText(hud.gold, 'g', D.zahl(Z.gold));
  setzeText(hud.tor, 't', `${Z.tor}/${D.TOR_FESTIGKEIT}`);
  hud.tor.classList.toggle('tief', Z.tor <= D.TOR_FESTIGKEIT * 0.3);
  setzeText(hud.tempo, 'v', Z.tempo + '×');
  const f = welle.phase === 'kampf' && welle.gesamt ? welle.erledigt / welle.gesamt : (welle.phase === 'pause' ? 0 : 1);
  const breite = (f * 100).toFixed(1) + '%';
  if (hud.cache.b !== breite) { hud.cache.b = breite; hud.balken.style.width = breite; }
  let ansage;
  if (pausiert) ansage = 'Pausiert';
  else if (welle.phase === 'pause') ansage = `Nächste Welle in ${Math.max(1, Math.ceil(welle.timer / Z.tempo))} s${D.istBossWelle(Z.welle) ? ' – Bosswelle!' : ''}`;
  else ansage = `${D.istBossWelle(Z.welle) ? 'Bosswelle · ' : ''}${welle.gesamt - welle.erledigt} Gegner übrig`;
  setzeText(hud.ansage, 'a', ansage);
  if (hud.torWackeln > 0) {
    hud.torWackeln -= dt;
    hud.tor.parentElement.style.transform = hud.torWackeln > 0 ? `translateX(${Math.sin(hud.torWackeln * 60) * 3}px)` : '';
  }
}

let meldungTimer = 0;
function meldung(titel, text = '', boese = false, dauer = 2.2) {
  const el = $('meldung');
  el.querySelector('b').textContent = titel;
  el.querySelector('span').textContent = text;
  el.classList.toggle('boese', boese);
  el.classList.add('an');
  meldungTimer = dauer;
}

$('tempo').addEventListener('click', () => {
  const max = Z.besteWelle >= D.TEMPO_3_AB_WELLE || TEST ? 3 : 2;
  if (Z.tempo >= max) {
    if (Z.tempo === 2 && max === 2) meldung('3× Tempo', `Wird ab Welle ${D.TEMPO_3_AB_WELLE} freigeschaltet.`, false, 1.8);
    Z.tempo = 1;
  } else Z.tempo++;
  speichernBald();
});

$('uebersicht').addEventListener('click', () => {
  const weit = kam.abstand > (NAH_ABSTAND + startKugel.radius) / 2;
  if (weit) { kam.ziel.copy(nahZiel); kam.abstand = NAH_ABSTAND; }
  else { kam.ziel.copy(startZiel); kam.abstand = startKugel.radius; }
  kam.azimut = startKugel.theta; kameraBegrenzen();
});
function uebersichtKnopfUpdate() {
  const weit = kam.abstand > (NAH_ABSTAND + startKugel.radius) / 2;
  setzeText($('uebersicht'), 'u', weit ? 'Näher' : 'Übersicht');
}

/* ---------- Panel ---------- */

let auswahl = null;
const panel = $('panel');
const fmt = (n, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const dps = s => s.schaden * s.rate * (1 + s.krit * (s.kritFaktor - 1));

function waehle(i) {
  auswahl = i;
  if (i === null) { panel.classList.remove('an'); return; }
  panel.classList.add('an');
  panelZeichnen(true);
}
$('schliessen').addEventListener('click', () => waehle(null));

let panelSchluessel = '';
function panelZeichnen(erzwingen) {
  if (auswahl === null) return;
  const i = auswahl, s = Z.tuerme[i];
  const belegt = s !== null && s !== undefined;
  const frei = naechsterPlatz();
  let titel, unter, zeilen = [], knopf, aktiv, hinweis = '', leiste = belegt ? s : -1, klasse = 'knopf haupt';
  if (belegt) {
    const a = D.STUFEN[s], n = D.STUFEN[s + 1];
    titel = schuetzenName(s);
    unter = `Turm ${i + 1} · ${D.VOLK_NAME[a.volk]} ${D.ROEMISCH[a.stufe]} · Stufe ${s + 1}/9`;
    const z = (name, alt, neu, f = fmt) => zeilen.push([name, f(alt), n ? (neu > alt ? '→ ' + f(neu) : (neu < alt ? '→ ' + f(neu) : '')) : '']);
    z('Schaden', a.schaden, n ? n.schaden : a.schaden, v => D.zahl(v));
    z('Reichweite', a.reichweite, n ? n.reichweite : a.reichweite);
    z('Schüsse/s', a.rate, n ? n.rate : a.rate, v => fmt(v, 2));
    if (a.krit || (n && n.krit)) zeilen.push(['Kritisch', a.krit ? `${Math.round(a.krit * 100)} % ×${fmt(a.kritFaktor, 2)}` : '–', n && n.krit !== a.krit ? `→ ${Math.round(n.krit * 100)} %` : '']);
    z('Schaden/s', dps(a), n ? dps(n) : dps(a), v => D.zahl(v));
    if (n) {
      const k = n.kosten;
      const wechsel = n.volk !== a.volk;
      knopf = wechsel ? `Zu ${D.VOLK_NAME[n.volk]} aufsteigen (${D.zahl(k)} Gold)` : `Verbessern (${D.zahl(k)} Gold)`;
      if (wechsel) klasse = 'knopf gross';
      aktiv = Z.gold >= k;
      hinweis = `Nächste Stufe: ${schuetzenName(s + 1)} (${D.VOLK_NAME[n.volk].replace(/en$|e$/, '')} ${D.ROEMISCH[n.stufe]})`;
      if (!aktiv) hinweis += ` · noch ${D.zahl(k - Z.gold)} Gold`;
    } else { knopf = 'Höchste Stufe erreicht'; aktiv = false; hinweis = 'Dieser Turm ist vollendet.'; }
  } else if (i === frei) {
    const k = D.platzKosten(anzahlTuerme()), a = D.STUFEN[0];
    titel = 'Freier Turmplatz'; unter = `Platz ${i + 1} · hier kann ein Turm stehen`;
    zeilen = [['Schütze', schuetzenName(0), ''], ['Schaden', D.zahl(a.schaden), ''], ['Reichweite', fmt(a.reichweite), ''], ['Schüsse/s', fmt(a.rate, 2), '']];
    knopf = `Turm bauen (${D.zahl(k)} Gold)`; aktiv = Z.gold >= k;
    hinweis = aktiv ? '' : `Noch ${D.zahl(k - Z.gold)} Gold – die Gegner bringen welches.`;
  } else {
    titel = 'Gesperrter Platz'; unter = `Platz ${i + 1}`;
    knopf = 'Noch gesperrt'; aktiv = false;
    hinweis = frei >= 0 ? `Baue zuerst auf Platz ${frei + 1} (golden markiert).` : '';
  }
  const schl = [titel, unter, JSON.stringify(zeilen), knopf, aktiv, hinweis, klasse].join('|');
  if (!erzwingen && schl === panelSchluessel) return;
  panelSchluessel = schl;
  $('panelTitel').textContent = titel;
  $('panelUnter').textContent = unter;
  $('stufenleiste').innerHTML = D.STUFEN.map((st, n) => `<i class="${st.volk}${n <= leiste ? ' an' : ''}${n % 3 === 0 && n ? ' trenn' : ''}"></i>`).join('');
  $('stufenleiste').hidden = !belegt;
  $('panelWerte').innerHTML = zeilen.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('');
  const kn = $('panelKnopf');
  kn.textContent = knopf; kn.disabled = !aktiv; kn.className = klasse;
  $('panelHinweis').textContent = hinweis;
}
$('panelKnopf').addEventListener('click', () => {
  if (auswahl === null) return;
  const s = Z.tuerme[auswahl];
  if (s === null || s === undefined) turmBauen(auswahl); else turmVerbessern(auswahl);
  panelZeichnen(true);
});

/* ---------- Eingabe: Wischen, Pinch, Tippen ---------- */

const zeiger = new Map();
let geste = null;
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function verschieben(dx, dy) {
  const proPixel = kam.istAbstand * 2 * Math.tan(THREE.MathUtils.degToRad(kamera.fov / 2)) / innerHeight;
  const th = kam.azimut;
  const rx = Math.cos(th), rz = -Math.sin(th);   // rechts
  const fx = -Math.sin(th), fz = -Math.cos(th);  // vorwärts (in die Szene)
  kam.ziel.x -= rx * dx * proPixel; kam.ziel.z -= rz * dx * proPixel;
  kam.ziel.x += fx * dy * proPixel * 1.4; kam.ziel.z += fz * dy * proPixel * 1.4;
  kameraBegrenzen();
}
function zweiFinger() {
  const [a, b] = [...zeiger.values()];
  return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), w: Math.atan2(b.y - a.y, b.x - a.x) };
}
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture?.(e.pointerId);
  zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (zeiger.size === 1) geste = { t: performance.now(), weg: 0, mehr: false, knopf: e.button, x: e.clientX, y: e.clientY };
  else if (geste) geste.mehr = true;
});
canvas.addEventListener('pointermove', e => {
  const p = zeiger.get(e.pointerId);
  if (!p) return;
  if (zeiger.size === 2) {
    const alt = zweiFinger();
    p.x = e.clientX; p.y = e.clientY;
    const neu = zweiFinger();
    if (neu.d > 10 && alt.d > 10) kam.abstand *= alt.d / neu.d;
    let dw = neu.w - alt.w; dw = Math.atan2(Math.sin(dw), Math.cos(dw));
    kam.azimut -= dw;
    verschieben(neu.mx - alt.mx, neu.my - alt.my);
    return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (geste) geste.weg += Math.abs(dx) + Math.abs(dy);
  if (geste && (geste.knopf === 2 || e.shiftKey)) { kam.azimut -= dx * 0.005; kameraBegrenzen(); }
  else verschieben(dx, dy);
});
function zeigerEnde(e) {
  if (!zeiger.has(e.pointerId)) return;
  zeiger.delete(e.pointerId);
  if (zeiger.size === 0 && geste) {
    if (!geste.mehr && geste.weg < 12 && performance.now() - geste.t < 500 && e.type === 'pointerup') tippen(e.clientX, e.clientY);
    geste = null;
  }
}
canvas.addEventListener('pointerup', zeigerEnde);
canvas.addEventListener('pointercancel', zeigerEnde);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); kam.abstand *= 1 + Math.sign(e.deltaY) * 0.1; kameraBegrenzen(); }, { passive: false });

function tippen(x, y) {
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, kamera);
  const hit = raycaster.intersectObjects(trefferKoerper, false)[0];
  if (hit) waehle(hit.object.userData.platz);
  else waehle(null);
}

/* ================= Speichern, Laden, Offline-Ertrag ================= */

let speicherBedarf = false;
const speichernBald = () => { speicherBedarf = true; };
function speichern() {
  try {
    const daten = {
      v: D.SPEICHER_VERSION, welle: Z.welle, besteWelle: Z.besteWelle, gold: Z.gold, tor: Z.tor, tempo: Z.tempo,
      kills: Z.kills, tuerme: Z.tuerme, goldProMinute: Z.goldProMinute, goldGesamt: Z.goldGesamt, zeit: Date.now(),
    };
    localStorage.setItem(SCHLUESSEL, JSON.stringify(daten));
    speicherBedarf = false;
  } catch (e) { console.warn('[Grenzwacht] Speichern fehlgeschlagen', e); }
}
function migrieren(d) {
  if (!d || typeof d !== 'object') return null;
  if (d.v === undefined) d.v = 1;
  // spätere Versionen: if (d.v === 1) { …; d.v = 2; }
  if (d.v !== D.SPEICHER_VERSION) return null;
  return d;
}
function laden() {
  try {
    const d = migrieren(JSON.parse(localStorage.getItem(SCHLUESSEL) || 'null'));
    if (!d) return null;
    const zahl = (v, f, min = 0) => (typeof v === 'number' && isFinite(v) && v >= min) ? v : f;
    Z.welle = Math.floor(zahl(d.welle, 1, 1));
    Z.besteWelle = Math.max(Z.welle, Math.floor(zahl(d.besteWelle, Z.welle, 1)));
    Z.gold = zahl(d.gold, 0);
    Z.tor = Math.min(D.TOR_FESTIGKEIT, Math.max(1, Math.floor(zahl(d.tor, D.TOR_FESTIGKEIT, 1))));
    Z.tempo = Math.min(3, Math.max(1, Math.floor(zahl(d.tempo, 1, 1))));
    if (Z.tempo === 3 && Z.besteWelle < D.TEMPO_3_AB_WELLE && !TEST) Z.tempo = 2;
    Z.kills = zahl(d.kills, 0);
    Z.goldProMinute = zahl(d.goldProMinute, 0);
    Z.goldGesamt = zahl(d.goldGesamt, 0);
    if (Array.isArray(d.tuerme)) {
      Z.tuerme = PLAETZE.map((_, i) => {
        const s = d.tuerme[i];
        return (typeof s === 'number' && s >= 0 && s < D.STUFEN.length) ? Math.floor(s) : null;
      });
      while (Z.tuerme.length && Z.tuerme[Z.tuerme.length - 1] === null) Z.tuerme.pop();
      if (Z.tuerme[0] === null || Z.tuerme[0] === undefined) Z.tuerme[0] = 0;
    }
    return d;
  } catch (e) { console.warn('[Grenzwacht] Spielstand unlesbar – neues Spiel.', e); return null; }
}

// Gold pro Spielminute (bei 1×) schätzen: gleitendes Fenster über die letzten ~5 Spielminuten
const ertragsProben = [];
let probenTimer = 0;
function ertragMessen(dtSpiel) {
  Z.spielZeit += dtSpiel;
  probenTimer += dtSpiel;
  if (probenTimer < 10) return;
  probenTimer = 0;
  ertragsProben.push([Z.spielZeit, Z.goldGesamt]);
  while (ertragsProben.length > 31) ertragsProben.shift();
  if (ertragsProben.length >= 4) {
    const [t0, g0] = ertragsProben[0], [t1, g1] = ertragsProben[ertragsProben.length - 1];
    const gpm = (g1 - g0) / ((t1 - t0) / 60);
    // nicht zu sprunghaft (Rückschläge beim Tor sollen den Wert nicht ruinieren)
    Z.goldProMinute = Z.goldProMinute > 0 ? Z.goldProMinute * 0.6 + gpm * 0.4 : gpm;
  }
}

function offlineErtrag(sekunden) {
  if (sekunden < 60 || !(Z.goldProMinute > 0)) return;
  const s = Math.min(D.OFFLINE_MAX_S, sekunden);
  const menge = Math.floor(Z.goldProMinute * (s / 60) * D.OFFLINE_ANTEIL);
  if (menge <= 0) return;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  const dauer = h ? `${h} Std. ${m} Min.` : `${Math.max(1, m)} Min.`;
  $('offlineText').textContent = `Deine Schützen haben ${dauer} lang die Grenze gehalten${sekunden > D.OFFLINE_MAX_S ? ' (höchstens 8 Std. zählen)' : ''} und Beute gemacht:`;
  $('offlineMenge').textContent = `+${D.zahl(menge)} Gold`;
  $('offline').hidden = false;
  pausiert = true;
  $('offlineOk').onclick = () => {
    $('offline').hidden = true; pausiert = false;
    goldBekommen(menge);
    teilchen.spruehen(new THREE.Vector3(TOR.x, 2, TOR.z), 0xffd060, 60, 2.5, 1, 3, 0.8);
    speichern();
  };
}

let dokumentVersteckt = false, verstecktSeit = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { dokumentVersteckt = true; verstecktSeit = Date.now(); speichern(); }
  else {
    dokumentVersteckt = false;
    if (!TEST && verstecktSeit && $('offline').hidden) offlineErtrag((Date.now() - verstecktSeit) / 1000);
    verstecktSeit = 0;
  }
});
addEventListener('pagehide', speichern);

/* ================= Start ================= */

const gespeichert = laden();
if (TEST && !gespeichert) Z.gold = 1e6;
for (let i = 0; i < Z.tuerme.length; i++) if (Z.tuerme[i] !== null && Z.tuerme[i] !== undefined) turmModellSetzen(i, false);
if (URL_P.has('welle')) Z.welle = Z.besteWelle = Math.max(1, parseInt(URL_P.get('welle')) || 1);
if (URL_P.has('stufe')) api_alleTuerme(parseInt(URL_P.get('stufe')) || 1);
if (gespeichert && !TEST && gespeichert.zeit) offlineErtrag((Date.now() - gespeichert.zeit) / 1000);

function api_alleTuerme(stufe) {
  const s = THREE.MathUtils.clamp(Math.round(stufe) - 1, 0, D.STUFEN.length - 1);
  Z.tuerme = PLAETZE.map(() => s);
  for (let i = 0; i < PLAETZE.length; i++) turmModellSetzen(i, true);
  speichernBald();
}

// Test-Schnittstelle für die anderen Agents
window.__grenzwacht = {
  zustand: Z, module: MODULE, THREE, szene, kamera, renderer, gegner, tuerme, plaetze, welleInfo: welle, GEGNER, STUFEN: D.STUFEN, SCHUETZEN,
  gold(n) { Z.gold = n; return Z.gold; },
  welle(n) {
    Z.welle = Math.max(1, Math.floor(n)); Z.besteWelle = Math.max(Z.besteWelle, Z.welle);
    for (const g of [...gegner]) gegnerEntfernen(g);
    welle.phase = 'pause'; welle.timer = 0.5; welle.schlange = [];
    return Z.welle;
  },
  alleTuerme: api_alleTuerme,
  turm(platz, stufe = 1) {
    for (let i = 0; i < platz; i++) if (Z.tuerme[i] === undefined) Z.tuerme[i] = null;
    Z.tuerme[platz] = THREE.MathUtils.clamp(Math.round(stufe) - 1, 0, 8); turmModellSetzen(platz, true); speichernBald();
  },
  bauen: turmBauen, verbessern: turmVerbessern,
  spawn(id, anzahl = 1, s = 0) { const r = []; for (let i = 0; i < anzahl; i++) { const g = gegnerErschaffen(id); g.s = s + i * 0.9; r.push(g); } return r; },
  tempo(n) { Z.tempo = n; return n; },
  pause(b = true) { pausiert = b; return pausiert; },
  auswahl: waehle,
  blick(opt = {}) { if (opt.x !== undefined) kam.ziel.x = opt.x; if (opt.z !== undefined) kam.ziel.z = opt.z; if (opt.abstand) kam.abstand = opt.abstand; if (opt.azimut !== undefined) kam.azimut = startKugel.theta + opt.azimut; kameraBegrenzen(); kameraSetzen(); },
  fokus(platz, abstand = 10) { const p = plaetze[platz]; kam.ziel.set(p.x, 0, p.z - 1.5); kam.abstand = abstand; kameraBegrenzen(); kameraSetzen(); },
  kameraStart() { kam.ziel.copy(startZiel); kam.abstand = startKugel.radius; kam.azimut = startKugel.theta; kameraSetzen(); },
  kameraNah() { kam.ziel.copy(nahZiel); kam.abstand = NAH_ABSTAND; kam.azimut = startKugel.theta; kameraSetzen(); },
  speichern, laden,
  offline(sekunden) { offlineErtrag(sekunden); },
  zuruecksetzen() { localStorage.removeItem(SCHLUESSEL); addEventListener('beforeunload', () => localStorage.removeItem(SCHLUESSEL)); location.reload(); },
  weglaenge: WEG_LAENGE,
};

let letzteZeit = performance.now();
let speicherTimer = 0, panelTimer = 0;
function frame(jetzt = performance.now()) {
  requestAnimationFrame(frame);
  const dtEcht = Math.min(0.1, Math.max(0, (jetzt - letzteZeit) / 1000)); letzteZeit = jetzt;
  const dt = pausiert ? 0 : dtEcht * Z.tempo;
  if (dt > 0) {
    const schritte = Math.ceil(dt / 0.04), d = dt / schritte;
    for (let i = 0; i < schritte; i++) { welleLogik(d); gegnerLogik(d); turmLogik(d); pfeilLogik(d); }
    ertragMessen(dt);
  }
  figurenUpdate(dt);
  teilchen.update(dt);
  glanzUpdate(dtEcht);
  try { umgebung.update && umgebung.update(dtEcht); } catch (e) { warnEinmal('umgebung.update', e); umgebung.update = null; }
  markierungenUpdate(dtEcht);
  kameraSetzen(dtEcht);
  zahlenUpdate(dtEcht);
  hudUpdate(dtEcht);
  uebersichtKnopfUpdate();
  if (meldungTimer > 0) { meldungTimer -= dtEcht; if (meldungTimer <= 0) $('meldung').classList.remove('an'); }
  panelTimer += dtEcht;
  if (panelTimer > 0.25) { panelTimer = 0; panelZeichnen(false); }
  speicherTimer += dtEcht;
  if (speicherTimer > 5) { speicherTimer = 0; if (speicherBedarf || dt > 0) speichern(); }
  renderer.render(szene, kamera);
}

renderer.compile(szene, kamera);
$('laden').classList.add('weg');
setTimeout(() => $('laden').remove(), 600);
if (!gespeichert) setTimeout(() => meldung('Grenzwacht', 'Halte die Orks vom Tor fern. Tippe auf Türme zum Verbessern.', false, 3.5), 400);
log('bereit', TEST ? '(Testmodus)' : '');
requestAnimationFrame(frame);
