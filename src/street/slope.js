import * as THREE from 'three/webgpu';
import { Frame, rgb, shade } from './batch.js';
import { inside } from './houses.js';
import { onQuay } from './quay.js';

const SUNK = -1.2;
const RIVER_BED = -9;
const PAVED_SLOPE = 0.55;
const PAVED_BELOW = 9.5;
const PARAPET = 0.95;
const WALL_HALF = 0.28;
const WALL_BLEND = 2.5;
const LEDGE = 1.6;
const STONE = rgb('#e2dccf');
const KERB = rgb('#b9b4aa');
const PAVING = [0.92, 0.92, 0.9];
const ROAD = [0.36, 0.36, 0.38];
const ROAD_HALF = 3.6;

export const UPPER_AREA = [[58, -10.6], [68, -12.4], [135, -26], [138, -13.5], [160, -16.2], [168, -16.6], [171.5, -23.6], [200, -30], [200, -37], [180, -37], [160, -40], [146, -42], [134, -47], [125, -41], [123, -32], [118, -30], [108, -27.6], [97, -25.4], [83, -24.8], [74, -23.8], [70, -18.6], [58, -16]];
export const ROADS = [
  [[84, -75], [110, -63.5], [136, -41.5], [146, -36.8], [168, -31.6], [193, -34.6], [259, -54.8]],
  [[168, -31.6], [170, -20], [172.6, -13]],
];
const RETAINING_WALLS = [
  { points: [[69, -11], [135.8, -24.4]], high: -1 },
  { points: [[113.5, -15], [135.8, -24.4]], high: 1, besideStairs: true },
  { points: [[140, -10.6], [113.5, -10.6]], high: 1, besideStairs: true },
  { points: [[170, -15], [140, -10.6]], high: 1 },
];
const LOWER_QUAY = { north: -9.5, east: 146 };
const BANK = { south: -6, below: 1.5 };
const STAIRS = { from: 110.6, to: 137, tread: 0.4, south: -10.6, north: (x) => (x < 113.5 ? -15 : -15 - ((x - 113.5) / 22.3) * 9.4) };
const onStairs = (x, z) => x >= STAIRS.from - 3 && x <= STAIRS.to - 1 && z <= STAIRS.south + 0.5 && z >= STAIRS.north(x) - 0.5;

const wallFrames = RETAINING_WALLS.map(({ points: [[ax, az], [bx, bz]], high, besideStairs = false }) => {
  const length = Math.hypot(bx - ax, bz - az);
  return { f: new Frame(ax, 0, az, (bx - ax) / length, (bz - az) / length), length, high, besideStairs };
});

function besideWall({ f, length, high }, x, z) {
  const u = (x - f.x) * f.ux + (z - f.z) * f.uz;
  const up = ((x - f.x) * f.nx + (z - f.z) * f.nz) * high;
  return u >= 0 && u <= length && Math.abs(up) < WALL_BLEND ? { u, up } : null;
}

function toLine(points, x, z) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return best;
}

export function createSlope({ x0, z0, step, cols, rows, heights: measured }) {
  const sampler = (list) => (x, z) => {
    const at = (c, r) => list[Math.max(0, Math.min(rows - 1, r)) * cols + Math.max(0, Math.min(cols - 1, c))];
    const [c, r] = [(x - x0) / step, (z - z0) / step];
    const [c0, r0] = [Math.floor(c), Math.floor(r)];
    const near = at(c0, r0) * (1 - c + c0) + at(c0 + 1, r0) * (c - c0);
    const far = at(c0, r0 + 1) * (1 - c + c0) + at(c0 + 1, r0 + 1) * (c - c0);
    return near * (1 - r + r0) + far * (r - r0);
  };
  const raw = sampler(measured);
  const heights = measured.map((h, i) => {
    const [x, z] = [x0 + (i % cols) * step, z0 + Math.floor(i / cols) * step];
    const beside = wallFrames.map((wall) => ({ wall, at: besideWall(wall, x, z) })).filter((b) => b.at);
    if (!beside.length) return h;
    const above = beside.find((b) => b.at.up >= 0);
    if (!above) return SUNK;
    const { wall, at } = above;
    const [sx, , sz] = wall.f.at(at.u, 0, wall.high * WALL_BLEND);
    return raw(sx, sz);
  });
  const heightAt = sampler(heights);
  const rideHeight = (x, z, isUpper = inside(UPPER_AREA, x, z)) => (isUpper ? Math.max(0, heightAt(x, z)) : 0);
  return { heightAt, rideHeight, x0, z0, step, cols, rows, heights };
}

const crossesWall = (points) => wallFrames.some((wall) => {
  const sides = points.map(([x, z]) => besideWall(wall, x, z)).filter(Boolean).map((b) => b.up > 0);
  return sides.includes(true) && sides.includes(false);
});

export function slopeMeshes(slope, paved, land) {
  const { x0, z0, step, cols, rows, heights } = slope;
  const position = [];
  const normal = [];
  const uv = [];
  const color = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [x, z, h] = [x0 + c * step, z0 + r * step, heights[r * cols + c]];
    const isBank = z > BANK.south && (h < BANK.below || x < LOWER_QUAY.east) && !onQuay(x, z);
    const isLevel = onQuay(x, z) && (h < 0.04 || (z > LOWER_QUAY.north && x < LOWER_QUAY.east));
    position.push(x, h < -2.8 || isBank ? RIVER_BED : isLevel ? SUNK : h, z);
    const n = new THREE.Vector3(slope.heightAt(x - 1, z) - slope.heightAt(x + 1, z), 2, slope.heightAt(x, z - 1) - slope.heightAt(x, z + 1)).normalize();
    normal.push(n.x, n.y, n.z);
    uv.push(x, z);
    color.push(...(ROADS.some((road) => toLine(road, x, z) < ROAD_HALF) ? ROAD : PAVING));
  }
  const flat = [];
  const steep = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c;
    const cell = [a, a + 1, a + cols, a + cols + 1];
    if (crossesWall(cell.map((i) => [position[i * 3], position[i * 3 + 2]]))) continue;
    const ys = cell.map((i) => position[i * 3 + 1]);
    const [low, high] = [Math.min(...ys), Math.max(...ys)];
    if (onStairs(position[a * 3] + step / 2, position[a * 3 + 2] + step / 2)) continue;
    const meetsQuay = low === SUNK && high < 0.9;
    if (low === SUNK && !meetsQuay) continue;
    const isPaved = meetsQuay || (high - low < PAVED_SLOPE * step && high < PAVED_BELOW && low > -2);
    (isPaved ? flat : steep).push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  return [[flat, paved, 'slope-paved'], [steep, land, 'slope-land']].map(([index, material, name]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.name = name;
    return mesh;
  });
}

function retainingWall(batch, slope, { f, length, high, besideStairs }) {
  const groundAt = (u) => {
    const [x, , z] = f.at(u, 0, high * WALL_BLEND);
    return Math.max(0, slope.heightAt(x, z));
  };
  const back = new Frame(...f.at(length, 0, 0), -f.ux, -f.uz);
  for (let u = 0; u < length; u += 1.5) {
    const e = Math.min(length, u + 1.5);
    const [g0, g1] = [groundAt(u), groundAt(e)];
    const [h0, h1] = [g0 + PARAPET, g1 + PARAPET];
    for (const [frame, s, t, hs, ht] of [[f, u, e, h0, h1], [back, length - e, length - u, h1, h0]]) {
      batch.quad('ashlar', [frame.at(s, -0.1, WALL_HALF), frame.at(t, -0.1, WALL_HALF), frame.at(t, ht, WALL_HALF), frame.at(s, hs, WALL_HALF)], frame.dir(0, 0, 1), [[s, 0], [t, 0], [t, ht], [s, hs]], STONE);
    }
    batch.quad('granite', [f.at(u, h0, 0.34), f.at(e, h1, 0.34), f.at(e, h1, -0.34), f.at(u, h0, -0.34)], [0, 1, 0], [[u, 0], [e, 0], [e, 0.7], [u, 0.7]], shade(STONE, 1.1));
    if (besideStairs) continue;
    const [near, far] = high > 0 ? [LEDGE, 0] : [0, -LEDGE];
    const ledge = [f.at(u, g0 + 0.012, near), f.at(e, g1 + 0.012, near), f.at(e, g1 + 0.012, far), f.at(u, g0 + 0.012, far)];
    batch.quad('setts', ledge, [0, 1, 0], ledge.map(([x, , z]) => [x, z]), PAVING);
  }
}

function kerbs(batch, slope, road) {
  for (let i = 1; i < road.length; i++) {
    const [[ax, az], [bx, bz]] = [road[i - 1], road[i]];
    const length = Math.hypot(bx - ax, bz - az);
    const f = new Frame(ax, 0, az, (bx - ax) / length, (bz - az) / length);
    for (const side of [-1, 1]) for (let u = 0; u < length; u += 1.2) {
      const [x, , z] = f.at(u + 0.6, 0, side * ROAD_HALF);
      if (ROADS.some((other) => other !== road && toLine(other, x, z) < ROAD_HALF)) continue;
      const y = slope.heightAt(x, z);
      if (y > 0) batch.box('granite', f.shifted(0, y), u, u + 1.19, -0.1, 0.09, side * ROAD_HALF - 0.12, side * ROAD_HALF + 0.12, KERB, 'd');
    }
  }
}

function stairs(batch, slope) {
  let below = 0;
  for (let x = STAIRS.from; x < STAIRS.to; x += STAIRS.tread) {
    const north = STAIRS.north(x + STAIRS.tread);
    const top = Math.max(below, slope.heightAt(x + STAIRS.tread, (STAIRS.south + north) / 2));
    const [a, b] = [x, x + STAIRS.tread];
    batch.quad('granite', [[a, below - 0.05, north], [a, below - 0.05, STAIRS.south], [a, top, STAIRS.south], [a, top, north]], [-1, 0, 0], [[north, below], [STAIRS.south, below], [STAIRS.south, top], [north, top]], shade(KERB, 0.8));
    batch.quad('granite', [[a, top, STAIRS.south], [b, top, STAIRS.south], [b, top, north], [a, top, north]], [0, 1, 0], [[a, STAIRS.south], [b, STAIRS.south], [b, north], [a, north]], KERB);
    for (const [z, out] of [[north, -1], [STAIRS.south, 1]]) batch.quad('granite', [[a, -0.05, z], [b, -0.05, z], [b, top, z], [a, top, z]], [0, 0, out], [[a, 0], [b, 0], [b, top], [a, top]], shade(KERB, 0.7));
    below = top;
  }
}

export function buildSlope(batch, slope) {
  stairs(batch, slope);
  for (const wall of wallFrames) retainingWall(batch, slope, wall);
  for (const road of ROADS) kerbs(batch, slope, road);
}
