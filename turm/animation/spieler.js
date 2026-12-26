// Grenzwacht – Abspieler für Figuren-Clips: Überblenden, Tempo, Ereignisse, Treffer (additiv), Nachschwingen.
//
//   const sp = new Spieler(figur, CLIPS, { versatz: 0.3, streuung: 0.06, nachschwingen: erzeugeNachschwingen(figur) });
//   sp.spiele('schuss', { blende: 0.15, danach: 'bereit' });
//   sp.zieleAuf(punkt);                                    // Weltpunkt; oder sp.ziel.hoehe / sp.ziel.seite in Grad
//   sp.auf('loslassen', () => { const { ort, spitze, richtung } = sp.pfeilLage(); … });
//   sp.treffer({ richtung: flugrichtung, staerke: 1 });    // Vector3 (Welt, Flugrichtung) oder Grad (0 = Treffer von vorn)
//   sp.sterbe({ richtung });                               // wählt die passende Todesvariante
//   (Dreht sich das Objekt auf der Stelle, bleiben die Füße stehen und setzen in kleinen Schritten um; umsetzen: false schaltet das ab.)
//   sp.aktualisiere(dt, strecke);                          // strecke (Meter im Modellmaß) für Gehen/Laufen ohne Rutschen
//
// Clip: { name, titel, dauer (s), schleife, meterProZyklus?, ereignisse:[{name, phase, genau?}], pose(phase, opt) } – reine Funktion,
// opt = { rig, ziel:{hoehe, seite}, zeit }. genau: true → beim Melden steht die Figur exakt in der Haltung des Ereignisses.
// Eine Pose darf `fuesse` (aus Haltung.fuss) enthalten: dann bleiben die Füße auch bei Treffern und beim Überblenden stehen.
import * as THREE from 'three';
import { Haltung, klemme, weich, frakt, drehX, drehY, drehZ, GRAD } from './ik.js';

const V = THREE.Vector3, Q = THREE.Quaternion, EINS = new Q();
const winkel = x => Math.atan2(Math.sin(x), Math.cos(x)), SCHRITT = 0.24, NACHLAUF = 0.7;
// SCHRITT: Dauer eines Umsetzschritts beim Drehen auf der Stelle (s) · NACHLAUF: Zeit, in der beim Tod der Beckenversatz zur alten Haltung ausklingt (s)

export function mischePosen(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const k = {}, namen = new Set([...Object.keys(a.knochen), ...Object.keys(b.knochen)]);
  for (const n of namen) k[n] = (a.knochen[n] || EINS).clone().slerp(b.knochen[n] || EINS, t);
  const l = (x, y) => (x || 0) + ((y || 0) - (x || 0)) * t, haupt = t < 0.5 ? a : b;
  const p = { ...haupt, wurzel: a.wurzel.map((x, i) => l(x, b.wurzel[i])), knochen: k, bogenDreh: l(a.bogenDreh, b.bogenDreh), schwingung: l(a.schwingung, b.schwingung) };
  // Die Hand hält die Sehne nur, solange beide Clips das tun oder der haltende noch fast allein wirkt (sonst zöge sie die Sehne mit)
  if (a.sehne !== b.sehne) p.sehne = t < 0.12 ? a.sehne : t > 0.88 ? b.sehne : null;
  if (a.fuesse && b.fuesse) { p.fuesse = {}; for (const s of ['l', 'r']) { const x = a.fuesse[s], y = b.fuesse[s]; p.fuesse[s] = { p: x.p.clone().lerp(y.p, t), q: x.q.clone().slerp(y.q, t), pol: x.pol.clone().lerp(y.pol, t).normalize(), zehen: l(x.zehen, y.zehen) }; } p.neuLoesen = true; }
  else delete p.fuesse;
  return p;
}
// Beine nach Überblenden oder Treffer neu auf die Fußziele setzen: Füße bleiben stehen
function beineLoesen(rig, pose) {
  const h = new Haltung(rig); h.lokal = pose.knochen; h.versetze(...pose.wurzel);
  for (const s of ['l', 'r']) { const f = pose.fuesse[s]; h.bein(s, f.p, f.q, f.pol); h.setze('zehen_' + s, drehX(f.zehen)); }
  return pose;
}

// Pose um z Meter nach vorn (und x zur Seite) versetzen, samt Füßen
function schiebe(p, z, x = 0) {
  const n = { ...p, wurzel: [p.wurzel[0] + x, p.wurzel[1], p.wurzel[2] + z] };
  if (p.fuesse) { n.fuesse = {}; for (const s of ['l', 'r']) { const f = p.fuesse[s]; n.fuesse[s] = { ...f, p: f.p.clone().add(new V(x, 0, z)) }; } }
  return n;
}

export class Spieler {
  constructor(figur, clips, { versatz = 0, streuung = 0, nachschwingen = null, umsetzen = true } = {}) {
    this.umsetzen = umsetzen; this.stand = null;                            // stand: Richtung, in der jeder Fuß in der Welt steht
    this.figur = figur; this.clips = clips; this.versatz = versatz; this.tempo = 1; this.eigentempo = 1 + streuung * (frakt(versatz * 7.13) * 2 - 1);
    this.name = null; this.phase = 0; this.zeit = 0; this.alt = null; this.blende = 1; this.dauerBlende = 0; this.danach = null; this.fertig = false;
    this.ziel = { hoehe: 0, seite: 0 }; this.zielIst = { hoehe: 0, seite: 0 }; this.hoerer = {}; this.stoss = []; this.tot = false; this.zusatz = {}; // zusatz: weitere Angaben für pose(phase, opt)
    this.nachschwingen = nachschwingen;                                     // { update(dt), zuruecksetzen() } aus nachschwingen.js
  }
  get clip() { return this.clips[this.name]; }
  auf(name, fn) { (this.hoerer[name] ||= []).push(fn); return this; }
  _melde(name, d) { for (const f of this.hoerer[name] || []) f(name, d); for (const f of this.hoerer['*'] || []) f(name, d); }
  // ab: Startphase · blende: Sekunden · danach: Folgeclip nach dem Ende · weiter: gleichen Clip nicht neu starten
  spiele(name, { ab = null, blende = 0.15, danach = null, weiter = true } = {}) {
    const c = this.clips[name]; if (!c) throw new Error('Clip fehlt: ' + name);
    if (weiter && this.name === name && c.schleife && ab == null) { this.danach = danach; return this; }
    if (this.name && blende > 0) this.alt = this.blende < 1 ? { pose: this.letzte } : { name: this.name, phase: this.phase };
    else this.alt = null;
    this.dauerBlende = blende; this.blende = this.alt ? 0 : 1; this.name = name; this.danach = danach; this.fertig = false;
    this.phase = ab ?? (c.schleife ? frakt(this.versatz) : 0);
    return this;
  }
  // Rückgabe: zurückgelegte Meter dieses Schritts (Modellmaß), falls der Clip läuft
  aktualisiere(dt, strecke = null) {
    const c = this.clip; if (!c) return 0;
    this._umsetzen(dt, c);
    const t = dt * this.tempo; let dp = t * this.eigentempo / c.dauer, m = 0;
    if (c.meterProZyklus) { if (strecke != null) dp = strecke / c.meterProZyklus; m = dp * c.meterProZyklus; }
    const f = 1 - Math.exp(-dt * 9); for (const k of ['hoehe', 'seite']) this.zielIst[k] += (this.ziel[k] - this.zielIst[k]) * f;
    this._ereignisse(c, this.phase, dp);
    if (this.clip !== c) return m;                                          // ein Ereignis hat den Clip gewechselt
    this.phase += dp;
    if (c.schleife) this.phase = frakt(this.phase);
    else if (this.phase >= 1) { this.phase = 1; if (!this.fertig) { this.fertig = true; this._melde('ende', { clip: this.name, phase: 1 }); if (this.danach) this.spiele(this.danach, { blende: 0.2 }); } }
    if (this.alt) {
      this.blende += dt / Math.max(1e-3, this.dauerBlende); if (this.blende >= 1) { this.blende = 1; this.alt = null; }
      else {
        const x = this.alt, a = this.clips[x.name], los = a?.phasen?.loslassen; if (x.tempo) x.weg += t * this.eigentempo * x.tempo;
        if (los && x.phase < los) x.phase = Math.max(0, x.phase - 1.3 * t / a.dauer);   // abgebrochener Schuss: Bogen rückwärts absetzen, sonst löst er im Überblenden
        else if (a) { x.phase += x.tempo ? t * this.eigentempo * x.tempo / a.meterProZyklus : t / a.dauer; x.phase = a.schleife ? frakt(x.phase) : Math.min(1, x.phase); }
      }
    }
    if (this.nachlauf) this.nachlauf.t += t; this.zeit += t; for (const s of this.stoss) s.t += t; this.stoss = this.stoss.filter(s => s.t < 0.45);
    this._stelle(); this.nachschwingen?.update(dt);
    return m;
  }
  // Ereignisse im durchlaufenen Phasenbereich; die Figur steht beim Melden genau in der Haltung des Ereignisses
  _ereignisse(c, von, dp) {
    const l = []; for (const e of c.ereignisse || []) for (let k = 0; k <= Math.ceil(dp); k++) { const p = e.phase + k; if (p > von && p <= von + dp && (c.schleife || k === 0)) l.push([p, e]); }
    l.sort((a, b) => a[0] - b[0]);
    for (const [, e] of l) {
      if (e.genau) { const alt = this.phase; this.phase = e.phase - 1e-5; this._stelle(); this.phase = alt; }
      const vorher = this.phase; this.phase = e.phase; this._melde(e.name, { ...e, clip: this.name, phase: e.phase });
      if (this.clip !== c) return;
      this.phase = vorher;
    }
  }
  _pose() {
    const rig = this.figur.rig, opt = { rig, ziel: this.zielIst, zeit: this.zeit, ...this.zusatz }, c = this.clip;
    let p = c.pose(this.phase, opt);
    if (this.nachlauf) { const n = this.nachlauf, f = 1 - weich(0, 1, n.t / NACHLAUF); if (f > 0) p = schiebe(p, n.z * f, n.x * f); else this.nachlauf = null; }
    if (this.alt) { const w = weich(0, 1, this.blende), a = this.alt.pose || this.clips[this.alt.name].pose(this.alt.phase, opt); p = mischePosen(this.alt.weg ? schiebe(a, this.alt.weg) : a, p, w); }
    if (this.stand && p.fuesse) p = this._fussDrehung(p);
    if (this.stoss.length) p = this._stoesse(p);
    if (p.neuLoesen && p.fuesse) beineLoesen(rig, p);
    return p;
  }
  // Drehen auf der Stelle: Füße behalten ihre Weltrichtung, bis der Unterschied zu groß wird, dann setzt einer nach dem anderen um
  _umsetzen(dt, c) {
    if (!this.umsetzen || dt <= 0) return; const o = this.figur.objekt; o.updateWorldMatrix(true, false);
    const m = o.matrixWorld.elements, g = Math.atan2(m[8], m[10]); let s = this.stand;
    if (!s || this.tot || Math.abs(winkel(g - s.g)) > 1) { this.stand = { g, v: 0, an: null, t: 0, von: 0, l: g, r: g }; return; }
    s.v += (winkel(g - s.g) / dt - s.v) * (1 - Math.exp(-dt * 20)); s.g = g;
    if (c.meterProZyklus) { const f = Math.exp(-dt * 12); s.an = null; for (const b of ['l', 'r']) s[b] = g - winkel(g - s[b]) * f; return; }
    if (s.an) { s.t = Math.min(1, s.t + dt / SCHRITT); s[s.an] = s.von + winkel(g + klemme(s.v * 0.12, -0.35, 0.35) - s.von) * weich(0, 1, s.t); if (s.t >= 1) s.an = null; }
    else {
      const l = Math.abs(winkel(g - s.l)), r = Math.abs(winkel(g - s.r)), b = Math.abs(l - r) < 0.02 ? (winkel(g - s.l) > 0 ? 'l' : 'r') : l > r ? 'l' : 'r';
      if (Math.max(l, r) > (Math.abs(s.v) > 0.25 ? 0.20 : 0.05)) { s.an = b; s.t = 0; s.von = s[b]; }
    }
  }
  _fussDrehung(p) {
    const s = this.stand, fuesse = {}; let um = false;
    for (const b of ['l', 'r']) {
      const f = p.fuesse[b], d = klemme(winkel(s[b] - s.g), -0.95, 0.95), hub = s.an === b ? Math.sin(Math.PI * s.t) : 0; if (Math.abs(d) < 1e-3 && !hub) { fuesse[b] = f; continue; }
      const q = drehY(d / GRAD); um = true; fuesse[b] = { ...f, p: f.p.clone().applyQuaternion(q).add(new V(0, hub * 0.05, 0)), q: q.clone().multiply(f.q).multiply(drehX(hub * 9)), pol: f.pol.clone().applyQuaternion(q) };
    }
    return um ? { ...p, fuesse, neuLoesen: true } : p;
  }
  // Trefferzucken: Rumpf und Kopf geben in Schlagrichtung nach (steiler Anstieg, weiches Zurückfedern)
  _stoesse(p) {
    const k = { ...p.knochen }, w = [...p.wurzel]; let vor = 0, sei = 0;
    for (const s of this.stoss) { const x = s.t, a = s.staerke * (weich(0, 0.05, x) * (1 - weich(0.05, 0.30, x)) - 0.12 * weich(0.2, 0.30, x) * (1 - weich(0.30, 0.45, x))); vor += s.z * a; sei += s.x * a; }
    const m = Math.hypot(vor, sei), f = m > 1e-6 ? 1.5 * Math.tanh(m / 1.5) / m : 0; vor *= f; sei *= f;   // viele Treffer zugleich: Ausschlag bleibt begrenzt
    const a = m * f, zu = (n, g, dreh = 0) => { if (n in this.figur.rig.p) k[n] = drehX(vor * g).multiply(drehZ(-sei * g)).multiply(drehY(dreh * a)).multiply(k[n] || EINS); };
    zu('rumpf', 6.5); zu('brust', 10.5, 6); zu('hals', -5); zu('kopf', 13, -5); w[2] += vor * 0.032; w[0] += sei * 0.032; w[1] -= a * 0.012;
    const n = { ...p, knochen: k, wurzel: w }; if (p.fuesse) n.neuLoesen = true; return n;
  }
  _stelle() { this.letzte = this._pose(); this.figur.anwenden(this.letzte); }
  // Standbild: Clip an fester Phase, Nachschwingen eingependelt (für Vorschau und Prüfbilder, wiederholbar)
  setzePhase(name, phase, einschwingen = 1.0) {
    const c = this.clips[name]; this.name = name; this.alt = null; this.blende = 1; this.stoss = []; this.stand = null; this.nachlauf = null; Object.assign(this.zielIst, this.ziel);
    const N = this.nachschwingen, n = N ? Math.round(einschwingen * 60) : 0, ph = p => c.schleife ? frakt(p) : klemme(p);
    for (let i = n; i >= 0; i--) { this.phase = ph(phase - i / 60 / c.dauer); this.zeit = this.phase * c.dauer; this._stelle(); if (N) { if (i === n) N.zuruecksetzen(); N.update(1 / 60); } }
    this.phase = phase; return this;
  }

  // ---------------------------------------------------------------- Schnittstelle zum Kampf (Weltkoordinaten)
  // Lage des Pfeils am Bogen (im Ereignis „loslassen“ aufrufen): Nocke, Spitze, Richtung
  pfeilLage() {
    const b = this.figur.k.pfeil; b.updateWorldMatrix(true, false);
    const ort = b.getWorldPosition(new V()), drehung = b.getWorldQuaternion(new Q()), l = this.figur.satz.pfeilLaenge;
    const spitze = b.localToWorld(new V(0, 0, l)); return { ort, spitze, richtung: spitze.clone().sub(ort).normalize(), drehung };
  }
  // Höhe und Seite so einstellen, dass der Pfeil beim Lösen auf den Weltpunkt zeigt. Rückgabe: true, wenn im Zielbereich.
  zieleAuf(punkt) {
    const o = this.figur.objekt; o.updateWorldMatrix(true, false);
    const p = o.worldToLocal(punkt.clone()), G = this.clips.schuss?.grenzen || { hoehe: [-45, 20], seite: [-50, 50] };
    let q = this.clips.schuss?.pfeilUrsprung?.(this.figur.rig, this.ziel) || new V(-0.05, 1.55, 0.2), h = 0, s = 0;
    for (let i = 0; i < 3; i++) {                                           // Nocke wandert mit der Zielhöhe leicht mit
      const d = p.clone().sub(q); h = Math.atan2(d.y, Math.hypot(d.x, d.z)) / GRAD; s = Math.atan2(d.x, d.z) / GRAD;
      if (this.clips.schuss?.pfeilUrsprung) q = this.clips.schuss.pfeilUrsprung(this.figur.rig, { hoehe: klemme(h, ...G.hoehe), seite: klemme(s, ...G.seite) }); else break;
    }
    this.ziel.hoehe = klemme(h, ...G.hoehe); this.ziel.seite = klemme(s, ...G.seite);
    return h === this.ziel.hoehe && s === this.ziel.seite;
  }
  trefferpunkt(out = new V()) { const b = this.figur.k.brust; b.updateWorldMatrix(true, false); return b.localToWorld(out.set(0, 0.06, 0.03)); }
  knochenObjekt(name) { return this.figur.k[name] || this.figur.k.brust; }
  _richtung(r) {                                                            // → {x, z} der Schlagrichtung im Figurraum
    if (r && r.isVector3) { const q = this.figur.objekt.getWorldQuaternion(new Q()).invert(), d = r.clone().applyQuaternion(q); d.y = 0; if (d.lengthSq() < 1e-6) d.set(0, 0, -1); d.normalize(); return { x: d.x, z: d.z }; }
    const g = (r || 0) * GRAD; return { x: -Math.sin(g), z: -Math.cos(g) };
  }
  treffer({ richtung = 0, staerke = 1 } = {}) { if (this.tot) return; this.stoss.push({ t: 0, staerke, ...this._richtung(richtung) }); if (this.stoss.length > 3) this.stoss.shift(); }
  // Stirbt mit der Variante, die zur Schlagrichtung passt (von vorn → nach hinten, von hinten → nach vorn)
  // tempo: Geschwindigkeit im Moment des Todes (m/s im Modellmaß = Weltgeschwindigkeit ÷ Figurgröße), geht als opt.tempo an den Clip.
  // variante erzwingt einen Clip; sonst passt im Lauf die Variante am besten, deren laufphase der jetzigen Phase am nächsten liegt.
  sterbe({ richtung = 0, tempo = null, variante = null } = {}) {
    if (this.tot) return; this.tot = true; const d = this._richtung(richtung); if (tempo != null) this.zusatz.tempo = tempo;
    const v = Object.keys(this.clips).filter(n => /tod/.test(n)); if (!v.length) return;
    const c = this.clip, abstand = n => { const x = Math.abs(frakt(this.phase - (this.clips[n].laufphase || 0))); return Math.min(x, 1 - x); };
    const passend = v.includes(variante) ? variante : c?.meterProZyklus && v.every(n => this.clips[n].laufphase != null) ? v.reduce((a, b) => abstand(b) < abstand(a) ? b : a)
      : v.find(n => (this.clips[n].faellt || 1) * d.z > 0) || v[0]; this.spiele(passend, { blende: 0.12, ab: 0 });
    if (!this.alt) return;
    // Becken läuft stetig weiter: alte Haltung gleitet mit dem Lauftempo mit, ihr Versatz zum Todesclip klingt langsam aus statt in der kurzen Blende
    if (tempo && (this.alt.pose || c.meterProZyklus)) Object.assign(this.alt, { tempo, weg: 0 });
    const opt = { rig: this.figur.rig, ziel: this.zielIst, zeit: this.zeit, ...this.zusatz }, a = (this.alt.pose || c.pose(this.alt.phase, opt)).wurzel, b = this.clips[passend].pose(0, opt).wurzel;
    this.nachlauf = { t: 0, x: a[0] - b[0], z: a[2] - b[2] };
  }
  belebe(name) { this.tot = false; this.zusatz = {}; this.stoss = []; this.stand = null; this.nachlauf = null; this.alt = null; this.name = null; if (name) this.spiele(name, { blende: 0 }); }
}
