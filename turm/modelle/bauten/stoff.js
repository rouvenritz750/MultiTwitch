// Grenzwacht – Bauten: feine Maserung, Steinkorn und Rost auf den Modellen aus turm/modelle/bauten (Agent BAUTEN).
// Ohne Bildtexturen: Das Muster rechnet der Fragment-Shader aus der Lage im Modell. Es blendet aus, sobald es feiner als ein Bildpunkt würde.
//
// 1. Eigenständig:  const stoff = bautenStoff(); new THREE.InstancedMesh(bautenGeometrie(glb.teile.stand), stoff, n)
// 2. In einem vorhandenen Material: Punktattribut `sorte` (vec4, sorteVon(mat.name)) anlegen und die Stücke aus BAU_GLSL an den
//    genannten Stellen einsetzen. Wird ein Netz gedreht zusammengefasst, die Richtung sorte.xyz mitdrehen.
// Für niedrige Qualität genügt teilGeometrie mit MeshStandardMaterial({ vertexColors: true }).
import * as THREE from 'three';
import { teilGeometrie } from '../../glb.js';

const ART = { holz: 1, stein: 2, eisen: 3, tuch: 4, sack: 4, seil: 4, glut: 5 };
// Materialname → [Faserrichtung x, y, z, Stoffart]. Holz trägt die Richtung in Hundertsteln im Namen, z. B. holz_100_0_0; 0 = ohne Richtung
export function sorteVon(name) { const [art, x = 0, y = 0, z = 0] = (name || '').split('_'), l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l, ART[art] || 0]; }

export function bautenGeometrie(teil) {
  const g = teilGeometrie(teil), s = new Float32Array(g.attributes.position.count * 4); let o = 0;
  for (const { geo, mat } of teil) { const q = sorteVon(mat.name); for (let n = geo.index ? geo.index.count : geo.attributes.position.count; n--; o += 4) s.set(q, o); }
  g.setAttribute('sorte', new THREE.BufferAttribute(s, 4)); return g;
}

export const BAU_GLSL = {
  vKopf: 'attribute vec4 sorte; varying vec3 vBau; varying vec4 vSorte;',      // Vertex, nach <common>
  vOrt: 'vBau = position; vSorte = sorte;',                                    // Vertex, nach <begin_vertex>
  // Fragment, nach <common>
  fKopf: /* glsl */`
  varying vec3 vBau; varying vec4 vSorte; float bauHoehe = 0.0, bauRau = 0.0, bauMetall = 0.0;
  float bauH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float bauR(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bauH(i), bauH(i + vec3(1,0,0)), f.x), mix(bauH(i + vec3(0,1,0)), bauH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(bauH(i + vec3(0,0,1)), bauH(i + vec3(1,0,1)), f.x), mix(bauH(i + vec3(0,1,1)), bauH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float bauWeg(vec3 p) { vec3 w = fwidth(p); return 1.0 - smoothstep(0.35, 1.1, max(w.x, max(w.y, w.z))); }     // 0, wenn das Muster zu fein wird
  vec2 bauStein(vec3 q, float wb, float wc) {                    // x Helligkeit, y Höhe; das Raster steht schräg, damit es nicht auffällt
    q = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60) * q; float ga = bauR(q * 14.0), gb = bauR(q.zxy * 47.0), gc = bauR(q.yzx * 133.0), pore = smoothstep(0.70, 0.95, gb * 0.8 + gc * 0.2) * wb;
    return vec2((ga - 0.5) * 0.40 + (gb - 0.5) * 0.26 * wb + (gc - 0.5) * 0.30 * wc - 0.22 * pore, ga * 0.0070 + (gb * wb - pore * 0.6) * 0.0020 + gc * wc * 0.0007); }
`,
  // Fragment, nach <color_fragment>: verändert diffuseColor, setzt bauHoehe, bauRau, bauMetall
  farbe: /* glsl */`
      { int art = int(vSorte.w + 0.5); vec3 q = vBau;
        if (art == 1) {                                                // Holz: Muster entlang der Faser gestreckt
          bool faser = dot(vSorte.xyz, vSorte.xyz) > 0.5; vec3 f = vSorte.xyz; float l = dot(q, f);
          vec3 quer = q - f * l; quer += (bauR(quer * 9.0 + f * l * 1.7) - 0.5) * 0.030 * (vec3(1.0) - abs(f));
          vec3 a = (quer + f * l * 0.045) * 62.0, b = (quer + f * l * 0.045) * 190.0;
          float ga = bauR(a), gb = bauR(b + 7.0), wa = bauWeg(a) * (faser ? 1.0 : 0.45), wb = bauWeg(b), riss = faser ? smoothstep(0.74, 0.86, ga) * wa : 0.0;
          diffuseColor.rgb *= 1.0 + (ga - 0.5) * 0.42 * wa + (gb - 0.5) * 0.34 * wb; diffuseColor.rgb *= 1.0 - 0.42 * riss;
          bauHoehe = (gb * 0.35 * wb - riss) * 0.0011; bauRau = (gb - 0.5) * 0.12 * wb;
        } else if (art == 2) {                                         // Stein: Flecken, Korn und kleine Poren
          vec2 w = bauStein(q, bauWeg(q * 47.0), bauWeg(q * 133.0)); float t = clamp((abs(q.x) - 0.8) * 2.5, 0.0, 0.5);
          if (t > 0.0) w = mix(w, bauStein(q - vec3(2.0 * sign(q.x), 0.0, 0.0), bauWeg(q * 47.0), bauWeg(q * 133.0)), t);   // Mauerteile sind 2,0 breit: Muster schließt an
          diffuseColor.rgb *= 1.0 + w.x; bauHoehe = w.y;
        } else if (art == 3) {                                         // Eisen: matt, stellenweise Rost
          vec3 a = q * 30.0, b = q * 120.0; float ga = bauR(a), gb = bauR(b), wb = bauWeg(b), rost = smoothstep(0.55, 0.85, ga);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.058, 0.028), rost * 0.35) * (1.0 + (gb - 0.5) * 0.35 * wb); bauMetall = 0.40 * (1.0 - rost); bauRau = -0.28 * (1.0 - rost); bauHoehe = (ga * 0.5 + gb * 0.25 * wb) * 0.0012;
        } else if (art == 4) {                                         // Tuch, Sack, Seil: Gewebe
          vec3 a = q * 210.0; float w = bauWeg(a * 0.5); diffuseColor.rgb *= 1.0 + 0.14 * w * (sin(a.x * 3.1) * sin(a.y * 3.1)) + (bauR(q * 26.0) - 0.5) * 0.22;
        } }`,
  rau: 'roughnessFactor = clamp(roughnessFactor + bauRau, 0.3, 1.0);',         // nach <roughnessmap_fragment>
  metall: 'metalnessFactor = bauMetall;',                                      // nach <metalnessmap_fragment>
  // Fragment, nach <normal_fragment_maps>: Relief aus bauHoehe (in Einheiten)
  normale: /* glsl */`
      { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float d = dot(dx, r1);
        vec3 g = sign(d) * (dFdx(bauHoehe) * r1 + dFdy(bauHoehe) * r2); normal = normalize(abs(d) * normal - g); }`,
};

export function bautenStoff(mehr = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...mehr }), G = BAU_GLSL;
  const nach = (text, stelle, stueck) => text.replace(`#include <${stelle}>`, `#include <${stelle}>\n${stueck}`);
  m.onBeforeCompile = s => {
    let v = nach(s.vertexShader, 'common', G.vKopf + ' attribute vec3 leuchten; varying vec3 vGlut;'), f = nach(s.fragmentShader, 'common', 'varying vec3 vGlut;' + G.fKopf);
    v = nach(v, 'begin_vertex', G.vOrt + ' vGlut = leuchten;'); f = nach(f, 'color_fragment', G.farbe); f = nach(f, 'roughnessmap_fragment', G.rau); f = nach(f, 'metalnessmap_fragment', G.metall); f = nach(f, 'normal_fragment_maps', G.normale);
    f = nach(f, 'emissivemap_fragment', 'if (vSorte.w > 4.5) totalEmissiveRadiance += vGlut * (0.08 + 0.9 * smoothstep(0.35, 0.75, bauR(vBau * 70.0)));');
    s.vertexShader = v; s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'bauten-stoff-4'; return m;
}
