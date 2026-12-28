export const LEAF_VERT_PARS = /* glsl */ `
varying vec3 vLeafM;
varying vec3 vLeafDir;
varying vec3 vLeafNormal;
varying float vLeafNear;
varying float vTwigs;
`;

export const LEAF_NEAR = /* glsl */ `
float leafNear = 1.0 - smoothstep(20.0, 45.0, distance(cameraPosition.xz, wp));
`;

export const LEAF_VERT = /* glsl */ `
vLeafM = position * tScale * 4.0 + vec3(wp.x, 0.0, wp.y) * 0.37;
vLeafDir = position - aCenter.xyz;
vLeafNormal = normalize(normalMatrix * tIM * normal);
vLeafNear = leafNear * (1.0 - tStiff);
vTwigs = tBare * seasonW.w;
`;

export const LEAF_FRAG_PARS = /* glsl */ `
varying vec3 vLeafM;
varying vec3 vLeafDir;
varying vec3 vLeafNormal;
varying float vLeafNear;
varying float vTwigs;
float leafHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float leafNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(leafHash(i), leafHash(i + vec3(1, 0, 0)), f.x), mix(leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(1, 0, 1)), f.x), mix(leafHash(i + vec3(0, 1, 1)), leafHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float twigLine(vec3 p, float width) {
  return 1.0 - smoothstep(width * 0.6, width, abs(leafNoise(p) - 0.5));
}
`;

export const LEAF_FRAG = /* glsl */ `
if (vCrown > 0.5 && vLeafNear > 0.01) {
  float clump = leafNoise(vLeafM * 1.7);
  float leaf = leafNoise(vLeafM * 6.5);
  float rim = 1.0 - abs(dot(normalize(vLeafNormal), normalize(vViewPosition)));
  float cover = 0.5 * clump + 0.5 * leaf;
  float leafCut = mix(0.3, 0.62, smoothstep(0.35, 0.95, rim)) * vLeafNear;
  vec3 around = normalize(vLeafDir) * 5.0 + vLeafM * 0.15;
  float twigs = max(twigLine(around, 0.05), max(twigLine(around * 2.3 + 7.0, 0.07), twigLine(vLeafM * 3.1, 0.06)));
  if (vTwigs > 0.5) {
    if (twigs < 0.5 * vLeafNear) discard;
  } else {
    if (cover < leafCut) discard;
    diffuseColor.rgb *= mix(1.0, 0.55 + 0.9 * leaf, vLeafNear);
  }
}
`;
