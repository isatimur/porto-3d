import * as THREE from 'three/webgpu';
import { archPoints, archRing, Frame, openWall, reveal, rgb, shade } from './batch.js';
import { awning, GRANITE, inside, outline, pane, railing, sash, surround, TERRACE } from './houses.js';

export const WATER_Y = -3.5;
const PARAPET = 0.95;
const STONE = rgb('#e2dccf');
const IRON = rgb('#22282b');

export const WALL_LINE = [[-84.2, 2.9], [-66.6, 2.9], [-66.6, -0.4], [-10.4, -3.7], [71, -20]];
export const EDGE_LINE = [[-172, 39], [-90, 30.5], [-55.2, 25], [-54.8, 17.3], [-10.4, 10.6], [51.6, 1.8], [87.7, -4.8], [106, -6], [118, -5], [133, 3], [144, 3.4]];
const GROUND = [...EDGE_LINE, [144, -10], [136, -25], [71, -28], [-10.4, -9], [-84.2, -3], [-88, -75], [-172, -75]];
export const RIDE_AREA = [[-168, 37], [-90, 28.8], [-56.4, 23.4], [-56, 16], [-10.4, 9], [51.6, 0.2], [87.7, -6.4], [106, -7.5], [117.6, -6.6], [132.5, 1.4], [139, 1.6], [139, -9.2], [112, -9.2], [111.5, -18], [71, -9.8], [69, -18.4], [-10.4, -2.5], [-65.4, 0.8], [-65.4, 4.2], [-85.4, 4.2], [-90, -70], [-168, -70]];
export const onQuay = (x, z) => inside(GROUND, x, z);

const frameOf = ([ax, az], [bx, bz], y = 0) => {
  const length = Math.hypot(bx - ax, bz - az);
  return { f: new Frame(ax, y, az, (bx - ax) / length, (bz - az) / length), length };
};

export function wallPoint(s, out) {
  let left = s;
  for (let i = 2; i < WALL_LINE.length - 1; i++) {
    const { f, length } = frameOf(WALL_LINE[i], WALL_LINE[i + 1]);
    if (left <= length || i === WALL_LINE.length - 2) {
      const [x, , z] = f.at(left, 0, out);
      return { x, z, yaw: Math.atan2(f.nx, f.nz), f: f.shifted(left, 0, out) };
    }
    left -= length;
  }
  return null;
}
export const WALL_LENGTH = 139;

export function edgePoint(s, back) {
  let left = s;
  for (let i = 3; i < EDGE_LINE.length - 2; i++) {
    const { f, length } = frameOf(EDGE_LINE[i], EDGE_LINE[i + 1]);
    if (left <= length || i === EDGE_LINE.length - 3) {
      const [x, , z] = f.at(left, 0, -back);
      return { x, z, yaw: Math.atan2(f.nx, f.nz), f: f.shifted(left, 0, -back) };
    }
    left -= length;
  }
  return null;
}

function passage(batch, f, u, random) {
  const o = { u0: u + 0.7, u1: u + 4.9, v0: 0, v1: 4.35, arch: 2.05 };
  return { width: 5.6, openings: [o], finish() {
    const deep = -5;
    reveal(batch, 'ashlar', f, o, 0, deep, shade(STONE, 0.75), false);
    batch.face('ashlar', f, o.u0, o.u1, 0, o.v1, deep, shade(STONE, 0.42));
    archRing(batch, 'granite', f, o, 0.5, 0, 0.05, GRANITE, random);
    const inner = f.shifted(0, 0, deep);
    const w = { u0: u + 2, u1: u + 3.6, v0: 2.5, v1: 3.5, arch: 0.5 };
    pane(batch, inner, w, 0.03, random);
    sash(batch, inner, w, 0.03, rgb('#d9d4c8'), { bars: [4, 2] });
    batch.box('wood', inner, u + 1.5, u + 2.6, 0, 2.15, 0.02, 0.09, rgb('#1f4a38'), 'b');
    batch.box('wood', inner, u + 3, u + 4.1, 0, 2.15, 0.02, 0.09, rgb('#1f4a38'), 'b');
  } };
}

function shopDoor(batch, f, o, wood, random) {
  reveal(batch, 'granite', f, o, 0, -0.3, GRANITE);
  const mid = (o.u0 + o.u1) / 2;
  const top = o.v1 - 0.42;
  pane(batch, f, { ...o, v0: top + 0.05 }, -0.26, () => 0.1);
  for (const [a, b] of [[o.u0, mid], [mid, o.u1]]) {
    pane(batch, f, { u0: a + 0.09, u1: b - 0.09, v0: 0.55, v1: top - 0.08 }, -0.25, random() < 0.7 ? () => 0.2 : random);
    batch.box('wood', f, a, a + 0.09, 0, top, -0.28, -0.2, wood, 'b');
    batch.box('wood', f, b - 0.09, b, 0, top, -0.28, -0.2, wood, 'b');
    batch.box('wood', f, a + 0.09, b - 0.09, 0, 0.55, -0.28, -0.21, wood, 'b');
    batch.box('wood', f, a + 0.09, b - 0.09, top - 0.08, top, -0.28, -0.2, wood, 'b');
  }
  batch.box('wood', f, o.u0, o.u1, top, top + 0.07, -0.28, -0.18, wood, 'b');
  batch.box('granite', f, o.u0 - 0.24, o.u0, 0, o.v1, 0, 0.05, GRANITE, 'bd');
  batch.box('granite', f, o.u1, o.u1 + 0.24, 0, o.v1, 0, 0.05, GRANITE, 'bd');
  batch.box('granite', f, o.u0 - 0.3, o.u1 + 0.3, o.v1, o.v1 + 0.28, 0, 0.06, GRANITE, 'b');
}

const WOODS = ['#7a4a26', '#1f4a38', '#6b2a22', '#8a5a30', '#274d5a'];
const AWNINGS = ['#f3efe4', '#f3efe4', '#efe4c8', '#7a2430', '#2f5a48'];

function shop(batch, f, u, random, { blind }) {
  const width = blind ? 6.6 : 5.2;
  const mid = u + width / 2;
  const wood = rgb(WOODS[Math.floor(random() * WOODS.length)]);
  const doors = [[mid - 1.95, mid - 0.55], [mid + 0.55, mid + 1.95]].map(([u0, u1]) => ({ u0, u1, v0: 0, v1: 2.5 }));
  const half = blind ? 0.72 : 0.55;
  const window = { u0: mid - half, u1: mid + half, v0: blind ? 3.05 : 3.2, v1: blind ? 4.5 : 4.4, arch: blind ? 0.3 : half };
  return { width, openings: doors, upper: [window], finish() {
    for (const d of doors) shopDoor(batch, f, d, wood, random);
    reveal(batch, 'granite', f, window, 0, -0.25, GRANITE);
    surround(batch, f, window, GRANITE, !blind);
    pane(batch, f, window, -0.22, random);
    sash(batch, f, window, -0.22, wood, { bars: [2, 3] });
    if (blind) {
      archRing(batch, 'granite', f, { u0: mid - 2.55, u1: mid + 2.55, v0: 2.6, v1: 4.72, arch: 2.05 }, 0.34, 0, 0.045, GRANITE, random);
      batch.box('granite', f, mid - 1.05, mid + 1.05, 2.92, 3.05, 0, 0.42, GRANITE, 'b');
      railing(batch, f, mid - 1, mid + 1, 3.05, 0.4, IRON, { height: 0.85 });
    }
    if (random() < 0.8) awning(batch, f, mid - 2.35, mid + 2.35, 2.95, 1.5, rgb(AWNINGS[Math.floor(random() * AWNINGS.length)]), 0.45);
  } };
}

function wallRun(batch, a, b, random, order) {
  const { f, length } = frameOf(a, b);
  const bays = [];
  let u = 0.5;
  for (let i = 0; u < length - 5.4; i++) {
    const kind = order[i % order.length];
    const bay = kind === 'P' ? passage(batch, f, u, random) : shop(batch, f, u, random, { blind: kind === 'B' });
    if (u + bay.width > length - 0.2) break;
    bays.push(bay);
    u += bay.width + 0.35 + random() * 0.4;
  }
  const split = 2.95;
  const lower = [];
  const upper = [];
  for (const bay of bays) {
    for (const o of bay.openings) (o.v1 > split ? upper : lower).push(o);
    for (const o of bay.upper ?? []) upper.push(o);
  }
  const passages = upper.filter((o) => o.v0 === 0);
  const windows = upper.filter((o) => o.v0 > 0);
  const cuts = [0, ...passages.flatMap((o) => [o.u0 - 0.01, o.u1 + 0.01]), length];
  const damp = shade(STONE, 0.72);
  for (let i = 0; i < cuts.length; i += 2) {
    const [from, to] = [cuts[i], cuts[i + 1]];
    openWall(batch, 'ashlar', f, from, to, 0, split, 0, lower.filter((o) => o.u0 > from && o.u1 < to), damp, STONE);
    openWall(batch, 'ashlar', f, from, to, split, TERRACE + PARAPET, 0, windows.filter((o) => o.u0 > from && o.u1 < to), STONE);
  }
  for (const o of passages) openWall(batch, 'ashlar', f, o.u0 - 0.01, o.u1 + 0.01, 0, TERRACE + PARAPET, 0, [o], STONE);
  for (const bay of bays) bay.finish();

  for (let s = 0; s < length; s += 1.25) {
    const e = Math.min(length, s + 1.24);
    batch.box('granite', f, s, e, TERRACE + PARAPET - 0.02 + random() * 0.02, TERRACE + PARAPET + 0.16 + random() * 0.03, -0.5, 0.08 + random() * 0.03, shade(GRANITE, 0.72 + random() * 0.2), 'd');
  }
  batch.box('ashlar', f, 0, length, TERRACE - 0.35, TERRACE - 0.12, 0, 0.09, shade(STONE, 0.9), 'b');
  batch.face('ashlar', new Frame(...f.at(length, 0, -0.45), -f.ux, -f.uz), 0, length, TERRACE, TERRACE + PARAPET, 0, shade(STONE, 0.9));
  batch.rod('steel', f.at(0, TERRACE - 0.5, 0.07), f.at(length, TERRACE - 0.5, 0.07), 0.035, [0.32, 0.33, 0.34], 6);
  for (let s = 9; s < length; s += 17) batch.rod('steel', f.at(s, 0, 0.08), f.at(s, TERRACE + 0.6, 0.08), 0.05, [0.34, 0.35, 0.36], 6);
  batch.quad('setts', [f.at(0, TERRACE, -0.4), f.at(length, TERRACE, -0.4), f.at(length, TERRACE, -9), f.at(0, TERRACE, -9)], [0, 1, 0], [[0, 0], [length, 0], [length, 9], [0, 9]], [1, 1, 1]);
}

function buildWall(batch, random) {
  wallRun(batch, WALL_LINE[0], WALL_LINE[1], random, ['S', 'P', 'S']);
  const { f, length } = frameOf(WALL_LINE[1], WALL_LINE[2]);
  batch.box('ashlar', f, 0, length, 0, TERRACE + PARAPET, -0.45, 0, STONE, 'bd');
  wallRun(batch, WALL_LINE[2], WALL_LINE[3], random, ['P', 'S', 'B', 'S', 'P', 'B']);
  wallRun(batch, WALL_LINE[3], WALL_LINE[4], random, ['B', 'P', 'S', 'B', 'S']);
  const east = frameOf([71.4, -29], [71.4, -20]);
  for (const f of [east.f, new Frame(71, 0, -20, 0, -1)]) batch.face('ashlar', f, 0, east.length, 0, TERRACE + PARAPET, 0, STONE);
  const west = frameOf([-84.2, -14], WALL_LINE[0]);
  batch.box('ashlar', west.f, 0, west.length, 0, TERRACE + PARAPET, -0.45, 0, STONE, 'bd');
}

function buildQuay(batch, random) {
  const ring = outline(GROUND);
  const shape = ring.map(([x, z]) => new THREE.Vector2(x, z));
  for (const tri of THREE.ShapeUtils.triangulateShape(shape, [])) {
    const c = tri.map((i) => [ring[i][0], 0, ring[i][1]]);
    const up = (c[1][0] - c[0][0]) * (c[2][2] - c[0][2]) - (c[1][2] - c[0][2]) * (c[2][0] - c[0][0]) < 0;
    const order = up ? c : [c[0], c[2], c[1]];
    batch.tri('paving', order, [0, 1, 0], order.map((p) => [p[0] * 0.98 + p[2] * 0.2, p[2] * 0.98 - p[0] * 0.2]));
  }
  for (let i = 0; i < EDGE_LINE.length - 1; i++) {
    const { f, length } = frameOf(EDGE_LINE[i], EDGE_LINE[i + 1]);
    batch.face('riverwall', f, 0, length, -7, -0.25, 0, [0.4, 0.42, 0.36], [0.95, 0.95, 0.95]);
    for (let s = 0; s < length; s += 1.6) {
      const e = Math.min(length, s + 1.59);
      batch.box('granite', f, s, e, -0.26, 0.03 + random() * 0.012, -0.62, 0.07, shade(GRANITE, 0.66 + random() * 0.18), 'd');
    }
  }
  for (let i = 2; i < WALL_LINE.length - 1; i++) {
    const { f, length } = frameOf(WALL_LINE[i], WALL_LINE[i + 1]);
    batch.box('granite', f, 0, length, 0, 0.018, 5.35, 5.55, shade(GRANITE, 0.62), 'bd');
    batch.box('granite', f, 0, length, 0, 0.014, 0, 0.32, shade(GRANITE, 0.5), 'bd');
  }
  const ramp = frameOf([-9.6, 17.6], [48, 8.6]);
  const slope = (u) => -0.4 - (u / ramp.length) * 3.6;
  batch.quad('setts', [ramp.f.at(0, slope(0), 0), ramp.f.at(ramp.length, slope(ramp.length), 0), ramp.f.at(ramp.length, slope(ramp.length), -6.4), ramp.f.at(0, slope(0), -6.4)], [0, 1, 0], [[0, 0], [ramp.length, 0], [ramp.length, 6.4], [0, 6.4]], [0.75, 0.76, 0.68]);
  batch.quad('riverwall', [ramp.f.at(0, -7, 0), ramp.f.at(ramp.length, -7, 0), ramp.f.at(ramp.length, slope(ramp.length), 0), ramp.f.at(0, slope(0), 0)], ramp.f.dir(0, 0, 1), [[0, 0], [ramp.length, 0], [ramp.length, 5], [0, 5]], [0.6, 0.6, 0.52]);
}

function bench(batch, f) {
  const slat = rgb('#8b8378');
  for (const u of [-0.95, 0.8]) batch.box('granite', f, u, u + 0.16, 0, 0.38, -0.32, 0.32, shade(GRANITE, 0.55));
  for (let i = 0; i < 6; i++) batch.box('planks', f, -1.15, 1.15, 0.39, 0.435, -0.32 + i * 0.11, -0.23 + i * 0.11, slat);
  for (let i = 0; i < 3; i++) batch.box('planks', f, -1.15, 0.2, 0.55 + i * 0.12, 0.64 + i * 0.12, -0.36 - i * 0.03, -0.32 - i * 0.03, slat);
  for (const u of [-0.95, 0]) batch.box('steel', f, u, u + 0.05, 0.4, 0.9, -0.42, -0.36, [0.3, 0.3, 0.3]);
}

function bollard(batch, f) {
  batch.box('granite', f, -0.22, 0.22, 0, 0.34, -0.22, 0.22, shade(GRANITE, 0.7));
  batch.box('granite', f, -0.27, 0.27, 0.34, 0.5, -0.27, 0.27, shade(GRANITE, 0.8));
}

function lampPost(batch, f) {
  const grey = [0.2, 0.21, 0.22];
  const [x, y, z] = f.at(0, 0, 0);
  batch.lathe('steel', x, y, z, [[0.16, 0], [0.16, 0.25], [0.095, 0.32], [0.085, 6.6], [0, 6.65]], grey, 12);
  for (const s of [-1, 1]) {
    batch.rod('steel', f.at(0, 6.1, 0), f.at(s * 1.25, 6.5, 0), 0.035, grey, 6);
    batch.box('steel', f, s * 1.25 - 0.3, s * 1.25 + 0.3, 6.46, 6.56, -0.14, 0.14, grey);
    batch.box('paint', f, s * 1.25 - 0.24, s * 1.25 + 0.24, 6.44, 6.46, -0.1, 0.1, [1, 0.96, 0.86]);
  }
}

function parasol(batch, f, color, random) {
  const half = 1.55;
  const [low, high] = [2.35, 2.95];
  const corners = [[-half, half], [half, half], [half, -half], [-half, -half]];
  corners.forEach(([u, d], i) => {
    const [u2, d2] = corners[(i + 1) % 4];
    const n = [(u + u2) / (2 * half), 0, (d + d2) / (2 * half)];
    const k = shade(color, 0.94 + random() * 0.08);
    batch.tri('canvas', [f.at(u, low, d), f.at(u2, low, d2), f.at(0, high, 0)], f.dir(n[0] * 0.36, 0.93, n[2] * 0.36), [[0, 0], [2, 0], [1, 1.6]], k);
    batch.quad('canvas', [f.at(u, low - 0.22, d), f.at(u2, low - 0.22, d2), f.at(u2, low, d2), f.at(u, low, d)], f.dir(n[0], 0, n[2]), [[0, 0], [2, 0], [2, 0.2], [0, 0.2]], k);
    batch.rod('wood', f.at(0, high - 0.06, 0), f.at(u * 0.99, low - 0.02, d * 0.99), 0.014, rgb('#a98a5c'), 4);
  });
  batch.rod('steel', f.at(0, 0, 0), f.at(0, high + 0.08, 0), 0.03, [0.75, 0.75, 0.75], 8);
  const [x, y, z] = f.at(0, 0, 0);
  batch.lathe('granite', x, y, z, [[0.32, 0], [0.32, 0.09], [0.06, 0.12]], shade(GRANITE, 0.5), 12);
}

const roundPlanter = (batch, { x, y = 0, z }) => batch.lathe('granite', x, y, z, [[0.42, 0], [0.62, 0.12], [0.66, 0.62], [0.6, 0.66], [0.54, 0.62], [0, 0.58]], shade(GRANITE, 0.72), 20);

function leafCloud(list, x, y, z, r, count, colors, random, size = 0.09) {
  for (let i = 0; i < count; i++) {
    const t = random() * Math.PI * 2;
    const c = random() * 2 - 1;
    const s = Math.sqrt(1 - c * c);
    const k = r * (0.72 + 0.3 * Math.sqrt(random()));
    list.push({ x: x + Math.cos(t) * s * k, y: y + c * k * 0.94, z: z + Math.sin(t) * s * k, size: size * (0.7 + random() * 0.7), spin: random() * 6.28, tilt: random() * 3.14, color: colors[Math.floor(random() * colors.length)], k: 0.55 + 0.5 * (c * 0.5 + 0.5) + random() * 0.15 });
  }
}

export function leavesMesh(list, material) {
  const g = new THREE.PlaneGeometry(1, 1.7);
  const colors = new Float32Array(list.length * 3);
  const mesh = new THREE.InstancedMesh(g, material, list.length);
  const o = new THREE.Object3D();
  list.forEach((l, i) => {
    o.position.set(l.x, l.y, l.z);
    o.rotation.set(l.tilt, l.spin, l.spin * 1.7);
    o.scale.setScalar(l.size);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    colors.set(l.color.map((v) => v * l.k), i * 3);
  });
  g.setAttribute('color', new THREE.InstancedBufferAttribute(colors, 3));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const GREENS = ['#4f7a2a', '#5f8c34', '#3f6824', '#74993f'].map(rgb);
const YELLOWS = ['#e8b912', '#f1cb2b', '#d99f0c'].map(rgb);

function tree(batch, leaves, x, z, random, r = 3.6) {
  const bark = rgb('#6d5f50');
  batch.lathe('wood', x, 0, z, [[0.34, 0], [0.24, 0.5], [0.2, 2.6], [0.15, 3.4]], bark, 10);
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * 6.28 + random();
    batch.rod('wood', [x, 2.6 + random() * 0.6, z], [x + Math.cos(t) * r * 0.62, 4.2 + random() * 1.6, z + Math.sin(t) * r * 0.62], 0.06, bark, 5);
  }
  const lobes = 13;
  for (let i = 0; i < lobes; i++) {
    const t = i * 2.4;
    const level = (i + 0.5) / lobes;
    const spread = r * 0.66 * Math.sqrt(1 - (level * 1.5 - 0.6) ** 2);
    const size = r * (0.36 + random() * 0.18);
    leafCloud(leaves, x + Math.cos(t) * spread, 3.5 + level * r * 1.25, z + Math.sin(t) * spread, size, 620, GREENS, random, 0.17);
  }
  leafCloud(leaves, x, 5, z, r * 0.62, 1300, GREENS.map((c) => shade(c, 0.45)), random, 0.26);
}

const UPPER = {
  lamps: [[80, -14.4], [100, -18.4], [122, -22.8], [143, -31.2], [160, -27.2], [180, -28.4], [196, -31]],
  benches: [[148, -19.4, 0.1], [156, -20.6, 0.1], [163, -20, 0.1]],
  planters: [[143.5, -17.5], [152, -24], [160, -22.6]],
  bollards: [[141, -40.4], [147, -41], [153, -39.6], [159, -38.6], [165, -38.2], [171, -37.8]],
  rail: [[177.5, -21.6], [188, -24.6], [201, -27.4]],
};

function furnishUpper(batch, { leaves, solids, heightAt }, random) {
  const frameAt = (x, z, angle = 0) => new Frame(x, heightAt(x, z), z, Math.cos(angle), Math.sin(angle));
  for (const [x, z] of UPPER.lamps) {
    lampPost(batch, frameAt(x, z, Math.PI / 2));
    solids.push({ x, z, r: 0.25 });
  }
  for (const [x, z, angle] of UPPER.benches) {
    const f = frameAt(x, z, angle);
    bench(batch, f);
    for (const u of [-0.8, 0, 0.8]) solids.push({ x: x + f.ux * u, z: z + f.uz * u, r: 0.5 });
  }
  for (const [x, z] of UPPER.planters) {
    const f = frameAt(x, z);
    roundPlanter(batch, { x, y: f.y, z, f });
    leafCloud(leaves, x, f.y + 1.15, z, 0.62, 900, GREENS, random, 0.085);
    solids.push({ x, z, r: 0.75 });
  }
  for (const [x, z] of UPPER.bollards) {
    bollard(batch, frameAt(x, z));
    solids.push({ x, z, r: 0.45 });
  }
  for (let i = 1; i < UPPER.rail.length; i++) {
    const [[ax, az], [bx, bz]] = [UPPER.rail[i - 1], UPPER.rail[i]];
    const { f, length } = frameOf([ax, az], [bx, bz], heightAt(ax, az));
    railing(batch, f, 0, length, 0, 0, IRON, { height: 1.05, returns: false, dense: false });
  }
}

function furnish(batch, random) {
  const props = { table: [], chair: [], plant: [], barrel: [], board: [], lifebuoy: [], lantern: [] };
  const leaves = [];
  const solids = [];
  const solid = (x, z, r) => solids.push({ x, z, r });
  const solidRow = (f, half, r) => {
    for (const u of [-half, 0, half]) {
      const [x, , z] = f.at(u, 0, 0);
      solid(x, z, r);
    }
  };
  const spot = (p, turn = 0) => ({ x: p.x, y: 0, z: p.z, yaw: p.yaw + turn });

  const cream = rgb('#f1ead9');
  const terraceEnd = WALL_LENGTH - 29;
  for (let s = 6; s < terraceEnd; s += 3.35) {
    if (Math.abs(s - 62) < 2.5 || Math.abs(s - 118) < 2.5 || random() < 0.08) continue;
    const row = wallPoint(s, 3.4);
    const white = Math.floor(s / 24) % 3 === 1 ? rgb('#f7f5ef') : cream;
    parasol(batch, row.f, white, random);
    solid(row.x, row.z, 1.5);
    const set = Math.floor(s / 24) % 2 ? 'table' : 'chair';
    if (set === 'table') for (const [u, d] of [[-0.95, 0.6], [0.95, -0.6]]) {
      const [x, , z] = row.f.at(u, 0, d);
      props.table.push({ x, y: 0, z, yaw: row.yaw + (random() < 0.5 ? 0 : Math.PI / 2) + random() * 0.2 });
    } else {
      const [x, , z] = row.f.at(0.75, 0, 0.1);
      batch.lathe('paint', x, 0, z, [[0.22, 0], [0.05, 0.04], [0.04, 0.7], [0.44, 0.71], [0.44, 0.74], [0, 0.74]], [0.9, 0.9, 0.88], 18);
      for (let i = 0; i < 4; i++) {
        const t = (i / 4) * Math.PI * 2 + 0.4;
        props.chair.push({ x: x + Math.sin(t) * 0.78, y: 0, z: z + Math.cos(t) * 0.78, yaw: t + Math.PI + random() * 0.3 });
      }
    }
  }
  for (let s = 9; s < terraceEnd; s += 13 + random() * 6) {
    const p = wallPoint(s, 5.9);
    props.board.push(spot(p, random() * 0.6 - 0.3));
    solid(p.x, p.z, 0.4);
  }
  for (let s = 4; s < WALL_LENGTH - 4; s += 9 + random() * 5) {
    const p = wallPoint(s, 0.75);
    (random() < 0.45 ? props.barrel : props.plant).push(spot(p, random() * 6));
    solid(p.x, p.z, 0.5);
  }
  for (let s = 12; s < WALL_LENGTH; s += 22) props.lantern.push({ ...spot(wallPoint(s, 0.06)), y: 3.7 });

  for (let s = 5; s < 168; s += 9.5) {
    const p = edgePoint(s, 4.4);
    const k = Math.round(s / 9.5) % 4;
    if (k === 0 || k === 2) {
      bench(batch, p.f.turned(k ? Math.PI : 0));
      solidRow(p.f, 0.8, 0.5);
    } else if (k === 1) {
      roundPlanter(batch, p);
      leafCloud(leaves, p.x, 1.15, p.z, 0.62, 900, GREENS, random, 0.085);
      solid(p.x, p.z, 0.75);
    } else {
      batch.box('granite', p.f, -0.95, 0.95, 0, 0.48, -0.32, 0.32, shade(GRANITE, 0.7));
      for (let i = -3; i <= 3; i++) {
        const [x, , z] = p.f.at(i * 0.26, 0, 0);
        leafCloud(leaves, x, 0.58, z, 0.22, 70, GREENS, random, 0.07);
        leafCloud(leaves, x, 0.66, z, 0.22, 60, YELLOWS, random, 0.05);
      }
      solidRow(p.f, 0.62, 0.45);
    }
  }
  for (let s = 9; s < 170; s += 12) {
    const p = edgePoint(s, 1.5);
    bollard(batch, p.f);
    solid(p.x, p.z, 0.45);
  }
  for (let s = 14; s < 170; s += 26) {
    const p = edgePoint(s, 3.1);
    lampPost(batch, p.f.turned(Math.PI / 2));
    solid(p.x, p.z, 0.25);
  }
  for (const [x, z] of [[-74, 20], [-98, 22], [-122, 26]]) {
    tree(batch, leaves, x, z, random, 3.4 + random() * 0.6);
    solid(x, z, 0.5);
  }
  for (const s of [30, 86, 140]) props.lifebuoy.push({ ...spot(edgePoint(s, 0.4)), y: -0.7 });
  for (let i = 0; i < 9; i++) {
    const f = new Frame(-112 + (i % 3) * 4.2, 0, -6 + Math.floor(i / 3) * 4.2, 1, 0);
    parasol(batch, f, cream, random);
    solid(f.x, f.z, 1.5);
    props.table.push({ x: f.x + 0.8, y: 0, z: f.z, yaw: random() * 3 }, { x: f.x - 0.9, y: 0, z: f.z + 0.5, yaw: random() * 3 });
  }
  return { props, leaves, solids };
}

export const QUAY_SEED = 41;

export function dressQuay(batch, heightAt, random) {
  buildWall(batch, random);
  buildQuay(batch, random);
  const dressed = furnish(batch, random);
  furnishUpper(batch, { ...dressed, heightAt }, random);
  return dressed;
}

export function buildBoats(batch, random) {
  const barrels = [];
  const boat = (x, z, yaw, color) => {
    const f = new Frame(x, WATER_Y, z, Math.cos(yaw), Math.sin(yaw));
    const L = 9.5;
    const n = 22;
    const beam = (t) => 1.9 * Math.pow(Math.max(0, 1 - Math.abs(t) ** 2.6), 0.75) + 0.05;
    const keel = (t) => -0.35 + 1.5 * Math.abs(t) ** 3.2;
    const rim = (t) => 0.75 + 1.7 * Math.abs(t) ** 2.8;
    const wood = rgb(color);
    for (let i = 0; i < n; i++) {
      const [a, b] = [-1 + (2 * i) / n, -1 + (2 * (i + 1)) / n];
      for (const s of [-1, 1]) {
        const c = [[a * L, keel(a), s * beam(a) * 0.55], [b * L, keel(b), s * beam(b) * 0.55], [b * L, rim(b), s * beam(b)], [a * L, rim(a), s * beam(a)]];
        const order = s > 0 ? c : [c[1], c[0], c[3], c[2]];
        batch.quad('wood', order.map((q) => f.at(...q)), f.dir(-(beam(b) - beam(a)) * 0.6, -0.3, s), order.map((q) => [q[1], q[0]]), wood);
        const inner = order.map((q) => f.at(q[0], q[1], q[2] * 0.93)).reverse();
        batch.quad('wood', inner, f.dir(0, 0.3, -s), order.map((q) => [q[1], q[0]]), shade(wood, 0.8));
        batch.rod('wood', f.at(a * L, rim(a), s * beam(a)), f.at(b * L, rim(b), s * beam(b)), 0.07, shade(wood, 0.6), 5);
      }
      if (Math.abs(a) < 0.8) batch.quad('wood', [f.at(a * L, 0.3, beam(a) * 0.8), f.at(b * L, 0.3, beam(b) * 0.8), f.at(b * L, 0.3, -beam(b) * 0.8), f.at(a * L, 0.3, -beam(a) * 0.8)], [0, 1, 0], [[0, a * L], [0, b * L], [3, b * L], [3, a * L]], rgb('#9a7a55'));
    }
    batch.rod('wood', f.at(0.5, 0.2, 0), f.at(0.5, 9.2, 0), 0.11, rgb('#7c5a3a'), 8);
    batch.rod('wood', f.at(0.5, 8.6, -2.6), f.at(0.5, 8.6, 2.6), 0.07, rgb('#7c5a3a'), 6);
    batch.rod('canvas', f.at(0.5, 8.45, -2.5), f.at(0.5, 8.45, 2.5), 0.17, rgb('#e9e0cc'), 8);
    for (const s of [-1, 1]) batch.rod('iron', f.at(0.5, 9, 0), f.at(s * 7.6, 2, 0), 0.012, [0.3, 0.27, 0.22], 4);
    batch.rod('wood', f.at(-5.6, 2.3, 0), f.at(-12.5, -0.2, 0.4), 0.09, rgb('#7c5a3a'), 6);
    batch.box('wood', f, -7, -4.6, 1.75, 1.85, -1.2, 1.2, rgb('#8b6a45'));
    for (let i = 0; i < 8; i++) {
      const [bx, by, bz] = f.at(-2.6 + Math.floor(i / 2) * 1.05, 0.3, i % 2 ? 0.5 : -0.5);
      barrels.push({ x: bx, y: by, z: bz, yaw: random() * 6 });
    }
  };
  boat(-30, 20.2, -0.15, '#5b3a24');
  boat(4, 23.5, -0.2, '#7a2f22');
  boat(64, 9.5, -0.17, '#4b3324');
  boat(-108, 40.5, -0.1, '#5b3a24');
  boat(40, 70, 0.4, '#6b3a24');
  boat(-40, 215, -0.1, '#5b3a24');
  boat(20, 218, -0.05, '#7a2f22');
  return barrels;
}

export { archPoints };
