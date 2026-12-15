// Web Worker: rechnet die Züge der Computergegner, damit die Oberfläche nicht ruckelt.
import { bearbeite } from './engine.js';

self.onmessage = e => {
  const n = e.data;
  try { self.postMessage({ id: n.id, ok: true, ergebnis: bearbeite(n) }); }
  catch (fehler) { self.postMessage({ id: n.id, ok: false, fehler: String(fehler && fehler.message || fehler) }); }
};
self.postMessage({ bereit: true });
