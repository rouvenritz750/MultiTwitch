// Grenzwacht – Oberflächen für die Natur-Modelle (Agent NATUR). Die GLB enthalten nur Punktfarben; feine Gesteinskörnung und
// Unebenheit kommen hier aus einem einzigen, beim Laden berechneten Bild (256 × 256, kachelbar, keine Datei).
//   felsMaterial()  für wand_*, klippe_*, fels_*, geroell_*, stumpf_*    laubMaterial()  für nadel_*, busch_*, farn_*, gras_*
// Beide erwarten teilGeometrie(teil) aus turm/glb.js und gehen mit Mesh und InstancedMesh. Die Körnung liegt in Weltkoordinaten,
// läuft also über überlappende Wände ohne Naht weiter.
import * as THREE from 'three';

let bild = null;
export function koernung() {
  if (bild) return bild;
  const n = 256, h = new Float32Array(n * n), d = new Uint8Array(n * n * 4); let q = 7;
  const zufall = () => (q = (q * 16807) % 2147483647) / 2147483647, weich = t => t * t * t * (t * (t * 6 - 15) + 10);
  for (let o = 0, f = 4, a = 1; o < 6; o++, f *= 2, a *= 0.72) {                          // Gradientenrauschen, höhere Lagen als Grate
    const w = Float32Array.from({ length: f * f }, () => zufall() * Math.PI * 2), e = (i, j, u, v) => { const r = w[(j % f) * f + i % f]; return Math.cos(r) * u + Math.sin(r) * v; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n * f, v = y / n * f, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, S = weich(s), T = weich(t);
      const r = (e(i, j, s, t) * (1 - S) + e(i + 1, j, s - 1, t) * S) * (1 - T) + (e(i, j + 1, s, t - 1) * (1 - S) + e(i + 1, j + 1, s - 1, t - 1) * S) * T;
      h[y * n + x] += a * (o > 1 ? 0.7 - 2 * Math.abs(r) : r * 1.3);
    }
  }
  const mittel = h.reduce((a, b) => a + b, 0) / h.length, streu = Math.sqrt(h.reduce((a, b) => a + (b - mittel) ** 2, 0) / h.length), H = (x, y) => (h[((y + n) % n) * n + (x + n) % n] - mittel) / streu;
  const byte = v => Math.max(0, Math.min(255, 128 + v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = byte((H(x - 1, y) - H(x + 1, y)) * 55); d[k + 1] = byte((H(x, y - 1) - H(x, y + 1)) * 55); d[k + 2] = byte(H(x, y) * 42); d[k + 3] = 255; }
  bild = new THREE.DataTexture(d, n, n); bild.wrapS = bild.wrapT = THREE.RepeatWrapping; bild.magFilter = THREE.LinearFilter; bild.minFilter = THREE.LinearMipmapLinearFilter;
  bild.generateMipmaps = true; bild.anisotropy = 4; bild.needsUpdate = true; return bild;
}

// staerke: Helligkeitsunterschied, relief: Unebenheit, einfach: nur Farbe ohne Relief (Qualität niedrig)
export function felsMaterial({ staerke = 1, relief = 1, einfach = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = s => {
    s.uniforms.korn = { value: koernung() }; s.uniforms.kornStaerke = { value: new THREE.Vector2(staerke, relief) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOrt, vRicht;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 o = vec4(position, 1.0); vec3 r = normal;
      #ifdef USE_INSTANCING
        o = instanceMatrix * o; r = mat3(instanceMatrix) * r;
      #endif
      vOrt = (modelMatrix * o).xyz; vRicht = mat3(modelMatrix) * r; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D korn; uniform vec2 kornStaerke; varying vec3 vOrt, vRicht; vec3 kornN;\nvec3 kornBild(vec2 p) { return texture2D(korn, p * 0.8).rgb * 0.62 + texture2D(korn, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.21 + 0.37).rgb * 0.38 - 0.5; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 kw = pow(abs(normalize(vRicht)), vec3(4.0)); kw /= kw.x + kw.y + kw.z;
      vec3 kx = kornBild(vOrt.zy), ky = kornBild(vOrt.xz), kz = kornBild(vOrt.xy);
      diffuseColor.rgb *= clamp(1.0 + kornStaerke.x * 1.7 * (kx.b * kw.x + ky.b * kw.y + kz.b * kw.z), 0.35, 1.8);
      kornN = vec3(0.0, kx.g, kx.r) * kw.x + vec3(ky.r, 0.0, ky.g) * kw.y + vec3(kz.r, kz.g, 0.0) * kw.z;`);
    if (!einfach) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(kornN, 0.0)).xyz * 1.5 * kornStaerke.y);');
  };
  m.customProgramCacheKey = () => 'natur-fels' + einfach;
  return m;
}

// Blätter sind einwandig und tragen weiche, nach oben und außen gerichtete Normalen: beidseitig zeichnen, Normale nie umklappen
export function laubMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
  m.customProgramCacheKey = () => 'natur-laub';
  return m;
}
