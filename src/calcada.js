// The calçada (Portuguese pavement) material and its pattern ids. It lived in
// streetscape.js; roads.js needs it for the street surfaces drawn at boot, and
// streetscape.js pulls in the people, the street furniture and the POI signs,
// which only the deferred life layer uses. Here it stands alone so that the
// life chunk can load after the first frame.
import * as THREE from 'three';
import { S } from './geo.js';
import { createCalcadaTextures, createWetDryTexture } from './textures.js';
import { WEATHER_UNIFORMS } from './scene.js';

// pattern ids (aPat.x): 0 none (the vertex colour). A sidewalk strip carries
// which edge is the kerb: sidewalk + KERB_SIDE (kerb at the -y edge) or
// sidewalk - KERB_SIDE (kerb at +y); the basalt band runs along that edge.
export const CALCADA = { waves: 1, net: 2, sidewalk: 3, street: 4 };
export const KERB_SIDE = 0.25;
// the squares and streets paved in the wave ("mar largo") pattern: Braga's,
// and Porto's Baixa (Santa Catarina, the Liberdade and Batalha squares)
const WAVE_NAMES = /Pra[çc]a da Rep[úu]blica|Avenida Central|Largo do Pa[çc]o|Rossio|Pra[çc]a do Munic[íi]pio|Rua de Santa Catarina|Pra[çc]a da Liberdade|Pra[çc]a da Batalha|Largo dos L[óo]ios/i;
const SQUARE_NAMES = /^(Largo|Pra[çc]a|Praceta|Campo|Terreiro|Rossio|Adro|Avenida|Alameda)\b/i;
// the pattern of a street or square by its OSM name; kind 'square' for areas
export function calcadaPatternOf(name = '', kind = 'street') {
  if (WAVE_NAMES.test(name || '')) return CALCADA.waves;
  if (kind === 'square' || SQUARE_NAMES.test(name || '')) return CALCADA.net;
  return CALCADA.street;
}

// p: metres (x east, y south); pat: pattern, metres across the strip from
// its middle, half width (metres). Returns the linear albedo. The stone comes
// from textures.js (createCalcadaTextures): RGB albedo, sampled in world
// space and UV-tiled; A (the sett height) is left to the mip chain. The wave,
// net and sett scales below put the drawn stones at their real size (~8 cm
// setts, a 3.2 m "mar largo" band, a 2.2 m net).
const CALCADA_GLSL = /* glsl */ `
uniform sampler2D tCalWaves;
uniform sampler2D tCalNet;
uniform sampler2D tCalSide;
uniform sampler2D tCalStreet;
uniform sampler2D tWetDry;
uniform vec4 uWet; // z wetness 0..1 (rain), w rain intensity
const float CAL_WAVES = 0.0625; // uv tiles per metre (1 / 16 m)
const float CAL_NET = 0.0758;   // 1 / 13.2 m
const float CAL_SETTS = 0.893;  // 1 / 1.12 m
vec3 calCalcada(vec2 p, vec3 pat) {
  float px = max(length(fwidth(p)), 1e-4); // metres per pixel
  float k = pat.x;
  vec4 c;
  if (k < 1.5) c = texture2D(tCalWaves, p * CAL_WAVES);
  else if (k < 2.5) c = texture2D(tCalNet, p * CAL_NET);
  else if (k < 3.5) c = texture2D(tCalSide, p * CAL_SETTS);
  else c = texture2D(tCalStreet, p * CAL_SETTS);
  // the pattern mean: the far view flattens to it, so the paving reads as a
  // tone, not a shimmer of texels
  vec3 lime = k < 2.5 ? vec3(0.56, 0.54, 0.48) : k < 3.5 ? vec3(0.47, 0.455, 0.41) : vec3(0.448, 0.432, 0.384);
  vec3 bas = vec3(0.075, 0.075, 0.08);
  float avg = k < 1.5 ? 0.4 : k < 2.5 ? 0.26 : 0.0;
  vec3 col = mix(c.rgb, mix(lime, bas, avg), smoothstep(0.28, 0.7, px));
  // the streets: a black basalt band along both edges, over the setts
  if (k > 3.5) {
    float e = pat.z - abs(pat.y); // metres from the edge
    float band = 1.0 - smoothstep(0.4 - px, 0.4 + px, e);
    col = mix(col, bas, band * 0.92);
  } else if (k > 2.6 && abs(k - 3.0) > 0.1) {
    // a sidewalk: a narrow basalt edging along the kerb (Porto's pavements),
    // fading out where it would be thinner than a pixel
    float e = pat.z + sign(k - 3.0) * pat.y; // metres from the kerb edge
    float band = 1.0 - smoothstep(0.3 - px, 0.3 + px, e);
    col = mix(col, bas, band * 0.85 * (1.0 - smoothstep(0.25, 0.6, px)));
  }
  return col;
}`;

const ROAD_DETAIL_GLSL = /* glsl */ `
float rdHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float rdNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rdHash(i), rdHash(i + vec2(1.0, 0.0)), f.x), mix(rdHash(i + vec2(0.0, 1.0)), rdHash(i + 1.0), f.x), f.y);
}
vec3 rdAsphalt(vec3 base, vec2 p, float px) {
  float fine = 1.0 - smoothstep(0.004, 0.02, px);
  float mid = 1.0 - smoothstep(0.03, 0.14, px);
  float chips = rdHash(floor(p * 110.0));
  float patchy = rdNoise(p * 0.45) * 0.6 + rdNoise(p * 2.3) * 0.4;
  float vein = abs(rdNoise(p * 0.8 + rdNoise(p * 5.0) * 0.45) - 0.5);
  float crack = (1.0 - smoothstep(0.004, 0.012 + px * 0.6, vein)) * smoothstep(0.52, 0.66, rdNoise(p * 0.17 + 7.0));
  vec3 c = base * (0.86 + 0.28 * patchy);
  c *= 1.0 + (chips - 0.5) * 0.55 * fine;
  c += vec3(0.05) * step(0.955, chips) * fine;
  return c * (1.0 - 0.55 * crack * mid);
}
vec3 rdSetts(vec3 base, vec2 p, float px) {
  float near = 1.0 - smoothstep(0.02, 0.07, px);
  vec2 q = p / vec2(0.15, 0.115);
  float row = floor(q.y);
  q.x += rdHash(vec2(row, 3.0)) + 0.5 * mod(row, 2.0);
  vec2 id = vec2(floor(q.x), row);
  vec2 f = abs(fract(q) - 0.5) * 2.0;
  float edge = max(f.x * 0.96, f.y);
  float joint = smoothstep(0.76, 0.93, edge + (rdNoise(p * 60.0) - 0.5) * 0.1);
  float tone = 0.78 + 0.44 * rdHash(id);
  float worn = 0.9 + 0.2 * rdNoise(p * 38.0);
  vec3 stone = base * tone * worn * (1.06 - 0.16 * edge);
  vec3 c = mix(stone, base * 0.3, joint);
  return mix(base * (0.88 + 0.16 * rdNoise(p * 0.7)), c, near);
}
vec3 rdRoad(vec3 base, vec2 p) {
  float px = max(length(fwidth(p)), 1e-4);
  float light = dot(base, vec3(0.333));
  return light > 0.15 ? rdSetts(base, p, px) : rdAsphalt(base, p, px);
}`;

// The calçada maps are built once per quality tier and shared by every mesh
// (one texture set, UV-tiled), so the sampled paving adds no per-street draw.
const CAL_MAPS = {};
function calcadaMaps(lite) {
  const key = lite ? 'lite' : 'full';
  let m = CAL_MAPS[key];
  if (!m) {
    const size = lite ? 128 : 256;
    m = CAL_MAPS[key] = { ...createCalcadaTextures(size), wet: createWetDryTexture(lite ? 64 : 128) };
  }
  return m;
}

export function calcadaMaterial({ polygonOffsetUnits = -2, roughness = 0.9, lite = false, road = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits });
  mat.customProgramCacheKey = () => `calcada:${lite ? 1 : 0}:${road && !lite ? 1 : 0}`;
  mat.onBeforeCompile = (sh) => {
    const maps = calcadaMaps(lite);
    sh.uniforms.tCalWaves = { value: maps.waves };
    sh.uniforms.tCalNet = { value: maps.net };
    sh.uniforms.tCalSide = { value: maps.sidewalk };
    sh.uniforms.tCalStreet = { value: maps.street };
    sh.uniforms.tWetDry = { value: maps.wet };
    // live weather wetness (src/weather.js >= scene.js WEATHER_UNIFORMS);
    // shared by reference, so the uniforms need no per-frame update here
    sh.uniforms.uWet = WEATHER_UNIFORMS.cloudShape;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aPat;\nvarying vec3 vPat;\nvarying vec2 vCalW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = aPat;\nvCalW = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPat;\nvarying vec2 vCalW;\n${CALCADA_GLSL}${road && !lite ? ROAD_DETAIL_GLSL : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (vPat.x > 0.5) diffuseColor.rgb = calCalcada(vCalW * ${(1 / S).toFixed(1)}, vPat);${road && !lite ? `\nelse diffuseColor.rgb = rdRoad(diffuseColor.rgb, vCalW * ${(1 / S).toFixed(1)});` : ''}`)
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_FOG
// Wet paving, on top of the scene's shared wet patch: the wet/dry map
// (textures.js createWetDryTexture) gives the calçada its own puddle mask and
// damp grain, so the setts gloss in patches while dry stone stays rough.
if (uWet.z > 0.001 && vPat.x > 0.5) {
  vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz;
  float up = smoothstep(0.5, 0.9, wn.y);
  vec2 wd = texture2D(tWetDry, vCalW * 0.09).rg;
  float vWet = uWet.z * up;
  material.roughness = mix(material.roughness, 0.12, vWet * smoothstep(0.5, 0.85, wd.r));
  material.roughness = mix(material.roughness, material.roughness * (0.72 + 0.55 * wd.g), vWet * 0.4);
}
#endif`,
      );
  };
  return mat;
}
