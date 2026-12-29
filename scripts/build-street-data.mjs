import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { unpackFine } from '../src/terrain-fine.js';

const ROOT = resolve(import.meta.dirname, '..');
const DEG_E = 83830;
const DEG_N = 110574;
const HOME = { lat: 41.1496, lon: -8.611 };
const ORIGIN = { x: -60, z: 1000 };
const QUAY_M = 4.6;
const DEFAULT_HEIGHT = 7;
const FLOOR_M = 3.2;
const NEAR_M = 75;
const FAR_M = 850;
const STREET = { x0: -110, x1: 175 };
const TERRAIN_STEP = 12;
const RIVER_BED = -12;
const LOWEST_HOUSE_M = 2.5;
const UNDER_PATCH_M = 8;
const TREES = 2600;

function inside(p, x, z) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i];
    const [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

const read = (file) => JSON.parse(readFileSync(join(ROOT, 'data', file)));
const round = (v) => Math.round(v * 10) / 10;
const place = ([lat, lon]) => [round((lon - HOME.lon) * DEG_E - ORIGIN.x), round(-(lat - HOME.lat) * DEG_N - ORIGIN.z)];

const fine = unpackFine(new Uint8Array(gunzipSync(readFileSync(join(ROOT, 'data/terrain-fine.bin.gz')))));

function groundAt(x, z) {
  const lon = (x + ORIGIN.x) / DEG_E + HOME.lon;
  const lat = HOME.lat - (z + ORIGIN.z) / DEG_N;
  const { s, w, n, e } = fine.bbox;
  const c = Math.max(0, Math.min(fine.cols - 1.001, ((lon - w) / (e - w)) * (fine.cols - 1)));
  const r = Math.max(0, Math.min(fine.rows - 1.001, ((lat - s) / (n - s)) * (fine.rows - 1)));
  const c0 = Math.floor(c);
  const r0 = Math.floor(r);
  const at = (i, j) => fine.heights[j * fine.cols + i];
  const low = at(c0, r0) * (1 - c + c0) + at(c0 + 1, r0) * (c - c0);
  const high = at(c0, r0 + 1) * (1 - c + c0) + at(c0 + 1, r0 + 1) * (c - c0);
  return low * (1 - r + r0) + high * (r - r0) - QUAY_M;
}

const lidar = read('street-lidar.json');

function patchAt(x, z) {
  const { x0, z0, step, cols, rows, heights: patch } = lidar.ground;
  const c = Math.round((x - x0) / step);
  const r = Math.round((z - z0) / step);
  return c < 0 || r < 0 || c >= cols || r >= rows ? null : patch[r * cols + c];
}

const inPatch = (x, z, margin) => {
  const { x0, z0, step, cols, rows } = lidar.ground;
  return x >= x0 + margin && z >= z0 + margin && x <= x0 + (cols - 1) * step - margin && z <= z0 + (rows - 1) * step - margin;
};

const chance = (seed) => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function streetDistance([x, z]) {
  const dx = Math.max(STREET.x0 - x, 0, x - STREET.x1);
  const front = -((x + 10) * 0.2);
  return Math.hypot(dx, z - front);
}

const near = [];
const far = [];
read('buildings.json').buildings.forEach((b, id) => {
  const p = b.p.map(place);
  const mid = [0, 1].map((k) => p.reduce((sum, q) => sum + q[k], 0) / p.length);
  const distance = streetDistance(mid);
  if (distance > FAR_M || id === 5181 || id === 10348 || id === 10349 || id === 10350) return;
  const guessed = b.h === DEFAULT_HEIGHT || !b.h;
  const h = guessed ? FLOOR_M * (3 + Math.floor(chance(id) * 3)) : b.h;
  const base = round(Math.min(...p.map((q) => patchAt(...q) ?? groundAt(...q))));
  const top = lidar.eaves[id];
  const measured = top !== undefined && top - base >= LOWEST_HOUSE_M;
  const item = { id, p, h: measured ? round(top - base) : round(h), y: base };
  if (measured) item.t = top;
  else if (guessed) item.g = 1;
  (distance < NEAR_M && mid[1] < 60 ? near : far).push(item);
});

const box = { x0: -900, x1: 900, z0: -760, z1: 900 };
const cols = Math.round((box.x1 - box.x0) / TERRAIN_STEP) + 1;
const rows = Math.round((box.z1 - box.z0) / TERRAIN_STEP) + 1;
const rivers = read('nature.json').areas.filter((a) => a.k === 'water').flatMap((a) => a.r).map((ring) => ring.map(place));
const inRiver = (x, z) => rivers.some((ring) => inside(ring, x, z));
const heights = [];
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  const [x, z] = [box.x0 + c * TERRAIN_STEP, box.z0 + r * TERRAIN_STEP];
  const under = inPatch(x, z, TERRAIN_STEP) ? UNDER_PATCH_M : 0;
  heights.push(inRiver(x, z) ? RIVER_BED : round(Math.max(-2.4, groundAt(x, z)) - under));
}

const rings = [...near, ...far].map((b) => b.p);
const trees = [];
for (let i = 0; trees.length < TREES && i < TREES * 30; i++) {
  const x = round(box.x0 + chance(i * 3.1 + 1) * (box.x1 - box.x0));
  const z = round(box.z0 + chance(i * 7.7 + 2) * (box.z1 - box.z0));
  const y = groundAt(x, z);
  const steep = Math.hypot(groundAt(x + 9, z) - y, groundAt(x, z + 9) - y) / 9;
  if (y < 2 || inRiver(x, z) || chance(i * 5.3) > 0.03 + steep * 1.3) continue;
  if (streetDistance([x, z]) < 34 || rings.some((ring) => inside(ring, x, z))) continue;
  if (inPatch(x, z, 0) && patchAt(x, z) < 9) continue;
  trees.push([x, round(patchAt(x, z) ?? y), z, round(2.4 + chance(i * 9.1) * 2.6)]);
}

const street = {
  source: '© OpenStreetMap contributors (ODbL); LiDAR © DGT (CC BY 4.0)',
  near,
  far,
  trees,
  terrain: { x0: box.x0, z0: box.z0, step: TERRAIN_STEP, cols, rows, heights },
  slope: { ...lidar.ground, heights: lidar.ground.heights.map((h, i) => {
    const { x0, z0, step, cols: across } = lidar.ground;
    return inRiver(x0 + (i % across) * step, z0 + Math.floor(i / across) * step) ? RIVER_BED : h;
  }) },
};
const out = join(ROOT, 'public/street/ribeira.json');
writeFileSync(out, JSON.stringify(street));
console.log(near.length, 'near,', far.length, 'far,', Math.round(readFileSync(out).length / 1024), 'KB');
