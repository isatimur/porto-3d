import * as THREE from 'three/webgpu';
import { abs, attribute, cos, float, floor, fract, max, min, mix, mx_noise_float, normalMap, normalWorld, positionWorld, sin, smoothstep, step, texture, time, uv, vec2, vec3 } from 'three/tsl';

const DIR = `${import.meta.env.BASE_URL}street/tex/`;

const TILED = {
  ashlar: { metres: 3.1, tint: [3.1, 2.86, 2.55], grey: 0.72, relief: 0.75, stain: 0.5 },
  riverwall: { from: 'ashlar', metres: 3.0, tint: [1.9, 1.85, 1.6], grey: 0.7, relief: 1, stain: 0.7 },
  paving: { metres: 2.1, tint: [1.3, 1.24, 1.16], grey: 0.45, relief: 0.6, stain: 0.3 },
  setts: { metres: 1.9, tint: [1.55, 1.5, 1.48], grey: 0.6, relief: 1, stain: 0.35 },
  granite: { metres: 1.7, tint: [4.1, 3.9, 3.6], grey: 0.6, relief: 0.5, stain: 0.4 },
  roof: { metres: 1.7, tint: [1, 0.95, 0.92], grey: 0.1, relief: 1.1, stain: 0.4 },
  slate: { metres: 1.5, tint: [1.1, 1.12, 1.2], grey: 0.4, relief: 1, stain: 0.3 },
  plaster: { metres: 2.2, tint: [1.75, 1.75, 1.75], grey: 1, relief: 0.9, stain: 0.5 },
  metal: { metres: 1.6, flat: true, relief: 1, stain: 0.35, rough: 0.55 },
  wood: { metres: 1.1, flat: true, relief: 0.6, stain: 0.2, rough: 0.55 },
  planks: { from: 'wood', metres: 1.1, flat: true, relief: 0.6, stain: 0.35, rough: 0.7, turned: true },
  linen: { metres: 0.5, flat: true, relief: 0.5, stain: 0.05, rough: 0.95, sides: 2 },
};

export async function loadMaterials(renderer, { small = false } = {}) {
  const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', resizeQuality: 'high', ...(small ? { resizeWidth: 512, resizeHeight: 512 } : {}) });
  const anisotropy = Math.min(small ? 4 : 12, renderer.getMaxAnisotropy());
  const maps = new Map();
  const load = async (name, kind) => {
    const map = new THREE.Texture(await loader.loadAsync(`${DIR}${name}-${kind}.webp`));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = anisotropy;
    map.flipY = false;
    map.needsUpdate = true;
    maps.set(`${name}-${kind}`, map);
  };
  const names = Object.entries(TILED).filter(([, s]) => !s.from).map(([n]) => n);
  await Promise.all(names.flatMap((n) => ['color', 'normal', 'arm'].map((kind) => load(n, kind))));

  const out = {};
  for (const [name, spec] of Object.entries(TILED)) out[name] = tiled(maps, spec.from ?? name, spec);
  Object.assign(out, azulejos(anisotropy), plain(), { glass: glass(), leaf: leaf(), iron: iron(), dark: dark() });
  return out;
}

const tintColor = () => attribute('color', 'vec3');

function weather(amount) {
  const p = positionWorld;
  const broad = mx_noise_float(p.mul(0.35)).mul(0.5).add(0.5);
  const streaks = mx_noise_float(vec3(p.x.mul(2.3), p.y.mul(0.22), p.z.mul(2.3))).mul(0.5).add(0.5);
  const vertical = float(1).sub(abs(normalWorld.y));
  const dirt = mix(broad, streaks.mul(broad).mul(1.6), vertical);
  return mix(float(1), dirt.mul(0.95).add(0.42).clamp(0.45, 1.18), amount);
}

function tiled(maps, source, { metres, tint = [1, 1, 1], grey = 0, relief = 1, stain = 0.4, flat = false, rough = null, sides = 0, turned = false }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const at = (turned ? uv().yx : uv()).div(metres);
  const arm = texture(maps.get(`${source}-arm`), at);
  const wear = weather(stain);
  if (flat) m.colorNode = tintColor().mul(wear).mul(arm.r.mul(0.5).add(0.5));
  else {
    const c = texture(maps.get(`${source}-color`), at).rgb;
    const light = c.dot(vec3(0.3, 0.55, 0.15));
    m.colorNode = mix(c, vec3(light), grey).mul(vec3(...tint)).mul(tintColor()).mul(wear);
  }
  m.roughnessNode = rough === null ? arm.g.mul(0.92).add(0.06) : float(rough).add(arm.g.sub(0.5).mul(0.2));
  m.aoNode = arm.r;
  m.metalness = 0;
  m.normalNode = normalMap(texture(maps.get(`${source}-normal`), at), vec2(relief, relief));
  if (sides === 2) m.side = THREE.DoubleSide;
  return m;
}

const PATTERNS = {
  azulBlue: { ground: '#e6e9ec', ink: '#3b62a8', soft: '#8fa9d2', draw: 'star' },
  azulYellow: { ground: '#ccb16a', ink: '#efe2b2', soft: '#a98122', draw: 'cube' },
  azulGreen: { ground: '#dfe6da', ink: '#3d7a5a', soft: '#9dbfa4', draw: 'ring' },
  azulLilac: { ground: '#b79ab4', ink: '#7a5478', soft: '#d9c6d6', draw: 'plain' },
  azulRust: { ground: '#a4523c', ink: '#7d3626', soft: '#c57a62', draw: 'plain' },
  azulGrey: { ground: '#c9d2d8', ink: '#6d8593', soft: '#a7b8c2', draw: 'cube' },
};
const TILE_M = 0.14;
const TILES = 4;
const PX = 128;

function drawTile(g, kind, x, y, { ink, soft }) {
  const h = PX / 2;
  g.save();
  g.translate(x + h, y + h);
  g.fillStyle = ink;
  g.strokeStyle = ink;
  if (kind === 'star') {
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2);
      g.fillStyle = ink;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(h * 0.42, -h * 0.1, h * 0.86, 0); g.quadraticCurveTo(h * 0.42, h * 0.1, 0, 0); g.fill();
      g.beginPath(); g.arc(h, h, h * 0.46, Math.PI, Math.PI * 1.5); g.lineWidth = 9; g.stroke();
      g.fillStyle = soft;
      g.beginPath(); g.arc(h, h, h * 0.26, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(h * 0.42, h * 0.42, h * 0.2, h * 0.09, Math.PI / 4, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === 'cube') {
    g.beginPath(); g.moveTo(0, -h * 0.82); g.lineTo(h * 0.82, 0); g.lineTo(0, h * 0.82); g.lineTo(-h * 0.82, 0); g.closePath(); g.fill();
    g.fillStyle = soft;
    g.beginPath(); g.moveTo(0, -h * 0.5); g.lineTo(h * 0.5, 0); g.lineTo(0, h * 0.5); g.lineTo(-h * 0.5, 0); g.closePath(); g.fill();
    g.fillStyle = ink;
    g.beginPath(); g.arc(0, 0, h * 0.16, 0, Math.PI * 2); g.fill();
  } else if (kind === 'ring') {
    g.lineWidth = 10;
    g.beginPath(); g.arc(0, 0, h * 0.66, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = soft;
    g.beginPath(); g.arc(0, 0, h * 0.36, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}

function azulejoMaps(p, seed) {
  const size = PX * TILES;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = canvas.getContext('2d');
  g.fillStyle = p.ground;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < TILES; i++) for (let j = 0; j < TILES; j++) {
    const v = Math.abs(Math.sin((i * 7 + j * 13 + seed) * 12.9898)) * 0.12;
    drawTile(g, p.draw, i * PX, j * PX, p);
    g.fillStyle = `rgba(${v > 0.06 ? '30,30,40' : '255,255,255'},${v})`;
    g.fillRect(i * PX, j * PX, PX, PX);
    g.strokeStyle = 'rgba(70,64,56,0.75)';
    g.lineWidth = 3;
    g.strokeRect(i * PX, j * PX, PX, PX);
  }
  return new THREE.CanvasTexture(canvas);
}

function azulejos(anisotropy) {
  const out = {};
  Object.entries(PATTERNS).forEach(([name, p], i) => {
    const map = azulejoMaps(p, i);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;
    const m = new THREE.MeshStandardNodeMaterial();
    const at = uv().div(TILE_M * TILES);
    m.colorNode = texture(map, at).rgb.mul(tintColor()).mul(weather(0.4));
    const cell = floor(uv().div(TILE_M));
    const wobble = fract(sin(cell.dot(vec2(12.9898, 78.233))).mul(43758.5453));
    m.roughnessNode = wobble.mul(0.16).add(0.2);
    out[name] = m;
  });
  return out;
}

function plain() {
  const paint = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
  paint.colorNode = tintColor().mul(weather(0.22));
  const canvas = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  canvas.colorNode = tintColor().mul(weather(0.12));
  const lit = max(normalWorld.y.negate(), 0).mul(0.16);
  canvas.emissiveNode = tintColor().mul(lit);
  const steel = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0.75 });
  steel.colorNode = tintColor();
  const bridge = new THREE.MeshStandardNodeMaterial({ roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });
  bridge.colorNode = tintColor().mul(weather(0.35));
  return { paint, canvas, steel, bridge };
}

function iron() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.35 });
  m.colorNode = tintColor();
  return m;
}

function dark() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  m.colorNode = tintColor().mul(0.05);
  return m;
}

function glass() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.06, metalness: 0 });
  const seed = tintColor();
  const at = uv();
  const pleat = cos(at.x.mul(46).add(seed.g.mul(20))).mul(0.12).add(0.86);
  const parted = smoothstep(seed.g.mul(0.34), seed.g.mul(0.34).add(0.03), abs(at.x.sub(0.5)));
  const lace = step(0.35, seed.r).mul(mix(parted, float(1), step(0.7, seed.r)));
  const room = mix(vec3(0.03, 0.028, 0.026), vec3(0.11, 0.085, 0.06), smoothstep(0.1, 1, at.y).mul(seed.b));
  m.colorNode = mix(room, vec3(0.74, 0.72, 0.67).mul(pleat), lace);
  m.envMapIntensity = 1.6;
  m.userData.noShadow = true;
  return m;
}

function leaf() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  const p = uv().sub(0.5).mul(2);
  const width = float(1).sub(p.y.mul(p.y)).mul(0.62);
  m.opacityNode = step(abs(p.x), width);
  m.alphaTest = 0.5;
  m.colorNode = tintColor().mul(mix(float(0.7), float(1.25), smoothstep(0.02, 0.2, abs(p.x))));
  m.emissiveNode = tintColor().mul(0.06);
  return m;
}

export function farMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
  const at = uv();
  const cell = vec2(at.x.div(2.5), at.y.div(3.1));
  const q = fract(cell);
  const id = fract(sin(floor(cell).dot(vec2(12.9898, 78.233))).mul(43758.5453));
  const inside = (w, h) => step(abs(q.x.sub(0.5)), float(w)).mul(step(abs(q.y.sub(0.52)), float(h)));
  const wall = step(abs(normalWorld.y), 0.3);
  const frame = inside(0.27, 0.36).mul(wall);
  const pane = inside(0.2, 0.31).mul(wall);
  const base = tintColor().mul(weather(0.3));
  const panes = mix(vec3(0.07, 0.08, 0.1), vec3(0.6, 0.6, 0.58), step(0.62, id));
  m.colorNode = mix(mix(base, vec3(0.5, 0.49, 0.47), frame), panes, pane);
  m.roughnessNode = mix(float(0.88), float(0.12), pane);
  return m;
}

export function landMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const n = mx_noise_float(positionWorld.mul(0.06)).add(mx_noise_float(positionWorld.mul(0.4)).mul(0.5));
  const grit = mx_noise_float(positionWorld.mul(1.7)).mul(0.3).add(mx_noise_float(positionWorld.mul(5)).mul(0.2)).add(1);
  const steep = float(1).sub(normalWorld.y);
  const soil = mix(vec3(0.055, 0.085, 0.028), vec3(0.16, 0.135, 0.085), smoothstep(-0.2, 0.7, n.add(steep)));
  const rock = vec3(0.27, 0.245, 0.21).mul(n.mul(0.5).add(0.9));
  m.colorNode = mix(soil, rock, smoothstep(0.2, 0.42, steep.add(n.mul(0.1)))).mul(grit);
  return m;
}

export function waterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.09, metalness: 0 });
  const p = positionWorld.xz;
  const wave = (scale, speed, dx, dz) => mx_noise_float(vec3(p.x.mul(scale).add(time.mul(speed * dx)), p.y.mul(scale * 1.7).add(time.mul(speed * dz)), time.mul(speed * 0.6)));
  const height = (offset) => {
    const q = p.add(offset);
    const at = (scale, speed, dx, dz) => mx_noise_float(vec3(q.x.mul(scale).add(time.mul(speed * dx)), q.y.mul(scale * 1.7).add(time.mul(speed * dz)), time.mul(speed * 0.6)));
    return at(0.35, 0.5, 1, 0.2).mul(0.1).add(at(1.3, 0.8, 0.7, -0.4).mul(0.035)).add(at(4.2, 1.2, -0.5, 0.6).mul(0.009));
  };
  const e = 0.12;
  const h = height(vec2(0, 0));
  const distance = positionWorld.sub(vec3(0, 0, 0)).length();
  const calm = min(float(1), float(90).div(max(distance, 60)));
  const nx = h.sub(height(vec2(e, 0))).div(e).mul(calm);
  const nz = h.sub(height(vec2(0, e))).div(e).mul(calm);
  const world = vec3(nx, 1, nz).normalize();
  m.normalNode = world.transformDirection(THREE.TSL.cameraViewMatrix);
  m.colorNode = mix(vec3(0.012, 0.03, 0.03), vec3(0.03, 0.06, 0.055), wave(0.02, 0.1, 1, 1).mul(0.5).add(0.5));
  m.envMapIntensity = 1.2;
  return m;
}
