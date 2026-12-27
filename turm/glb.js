// Grenzwacht – kleiner GLB-Leser für die mit Sculta gebauten Modelle (turm/modelle/*.glb).
// Sculta exportiert je benanntem Teil (Variable im .sculta-Skript) einen Knoten mit Mesh; jedes Material
// (mat("name", color=…, metallic=…, roughness=…, emissive=…)) wird ein eigenes Primitive.
// Koordinaten: Sculta ist Z-oben, die GLB ist schon nach glTF Y-oben umgerechnet (Sculta X → X, Y → −Z, Z → Y).
// Eine Figur, die im Spiel nach +Z schauen soll, schaut im Sculta-Skript also nach −Y.
// Punktfarben (COLOR_0, linear, VEC3/VEC4 als Float, Uint8 oder Uint16 normiert) landen als Attribut 'color' (vec3) in der
// Geometrie und werden wie in glTF üblich mit der Materialfarbe malgenommen (Material dafür: vertexColors: true).
import * as THREE from 'three';

const cache = new Map();
const TYP = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const GROESSE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

// ladeGlb(url) → Promise<{ teile: { name: [{ geo: BufferGeometry, mat: { name, farbe:[r,g,b,a] (linear),
//   metall, rauheit, leuchten:[r,g,b] } }] }, namen: [...] }>   (pro URL nur einmal geladen)
export function ladeGlb(url) {
  const key = new URL(url, location.href).href;
  if (!cache.has(key)) cache.set(key, lade(key));
  return cache.get(key);
}

async function lade(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Modell nicht gefunden: ' + url + ' (' + res.status + ')');
  const buf = await res.arrayBuffer(), dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Keine GLB-Datei: ' + url);
  let off = 12, json = null, bin = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), typ = dv.getUint32(off + 4, true);
    if (typ === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (typ === 0x004E4942) bin = off + 8;
    off += 8 + len;
  }
  if (!json || bin === null) throw new Error('GLB unvollständig: ' + url);
  const accessor = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYP[a.componentType], n = GROESSE[a.type];
    if (!T || !n || (v.byteStride && v.byteStride !== n * T.BYTES_PER_ELEMENT)) throw new Error('GLB-Format nicht unterstützt');
    const start = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
    return new T(buf.slice(start, start + a.count * n * T.BYTES_PER_ELEMENT));
  };
  const mats = (json.materials || []).map(m => ({
    name: m.name || '',
    farbe: m.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1],
    metall: m.pbrMetallicRoughness?.metallicFactor ?? 0,
    rauheit: m.pbrMetallicRoughness?.roughnessFactor ?? 0.5,
    leuchten: m.emissiveFactor || [0, 0, 0],
  }));
  const standard = { name: '', farbe: [0.8, 0.8, 0.8, 1], metall: 0, rauheit: 0.6, leuchten: [0, 0, 0] };
  const teile = {};
  for (const node of json.nodes || []) {
    if (node.mesh == null) continue;
    const mesh = json.meshes[node.mesh];
    const name = node.name || mesh.name || ('teil' + node.mesh);
    teile[name] = mesh.primitives.filter(p => (p.mode ?? 4) === 4).map(p => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(accessor(p.attributes.POSITION), 3));
      if (p.attributes.NORMAL != null) g.setAttribute('normal', new THREE.BufferAttribute(accessor(p.attributes.NORMAL), 3));
      if (p.attributes.COLOR_0 != null) g.setAttribute('color', new THREE.BufferAttribute(punktfarben(json.accessors[p.attributes.COLOR_0], accessor(p.attributes.COLOR_0)), 3));
      if (p.indices != null) g.setIndex(new THREE.BufferAttribute(accessor(p.indices), 1));
      if (node.matrix || node.translation || node.rotation || node.scale) {
        const m = new THREE.Matrix4();
        if (node.matrix) m.fromArray(node.matrix);
        else m.compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1])));
        g.applyMatrix4(m);
      }
      return { geo: g, mat: p.material != null ? mats[p.material] : standard };
    });
  }
  return { teile, namen: Object.keys(teile) };
}

// COLOR_0 → Float32Array mit drei linearen Werten je Punkt (Alpha entfällt)
function punktfarben(a, roh) {
  const n = GROESSE[a.type], teiler = a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : 1;
  if (n < 3 || a.componentType === 5125) throw new Error('GLB-Punktfarben nicht unterstützt');
  const aus = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) aus[i * 3 + k] = roh[i * n + k] / teiler;
  return aus;
}

// teilGeometrie(teil) → eine BufferGeometry aus allen Primitives eines Teils, nicht indiziert,
// mit Vertex-Attributen 'color' (vec3, linear – passt zu vertexColors: true), 'metall', 'rauheit' (float)
// und 'leuchten' (vec3). Für MeshStandardMaterial({ vertexColors: true }) reicht 'color'.
export function teilGeometrie(teil) {
  const stuecke = teil.map(({ geo, mat }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const n = g.attributes.position.count;
    const farbe = new Float32Array(n * 3), leuchten = new Float32Array(n * 3);
    const metall = new Float32Array(n).fill(mat.metall), rauheit = new Float32Array(n).fill(mat.rauheit);
    const punkt = g.attributes.color;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) farbe[i * 3 + k] = mat.farbe[k] * (punkt ? punkt.array[i * 3 + k] : 1);
      leuchten.set(mat.leuchten, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(farbe, 3));
    g.setAttribute('leuchten', new THREE.BufferAttribute(leuchten, 3));
    g.setAttribute('metall', new THREE.BufferAttribute(metall, 1));
    g.setAttribute('rauheit', new THREE.BufferAttribute(rauheit, 1));
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });
  if (stuecke.length === 1) return stuecke[0];
  // einfach aneinanderhängen (alle haben dieselben Attribute)
  const ges = new THREE.BufferGeometry();
  for (const name of Object.keys(stuecke[0].attributes)) {
    const k = stuecke[0].attributes[name].itemSize;
    const arr = new Float32Array(stuecke.reduce((s, g) => s + g.attributes[name].count * k, 0));
    let o = 0;
    for (const g of stuecke) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    ges.setAttribute(name, new THREE.BufferAttribute(arr, k));
  }
  return ges;
}
