import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Batch, randomFrom } from '../src/street/batch.js';
import { inside } from '../src/street/houses.js';
import { EDGE_LINE, RIDE_AREA, edgePoint, furnish, wallPoint } from '../src/street/quay.js';

const { solids } = furnish(new Batch(), randomFrom(7));
const hits = (x, z, r) => solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r);

test('the ride area stays on the land side of the quay edge', () => {
  for (const [x, z] of RIDE_AREA.slice(0, 8)) {
    const nearest = Math.min(...EDGE_LINE.map(([ex, ez]) => Math.hypot(ex - x, ez - z)));
    assert.ok(nearest > 0.8, `${x},${z} is ${nearest.toFixed(2)} m from the edge`);
  }
});

test('points along the wall and the edge lie on opposite sides of the promenade', () => {
  for (let s = 10; s < 150; s += 10) {
    const wall = wallPoint(s, 2);
    const edge = edgePoint(s, 2);
    assert.ok(inside(RIDE_AREA, wall.x, wall.z), `wall ${s}`);
    assert.ok(inside(RIDE_AREA, edge.x, edge.z), `edge ${s}`);
    assert.ok(edge.z > wall.z);
  }
});

test('a clear lane runs along the whole promenade', () => {
  for (let s = 0; s < 150; s += 0.5) {
    const p = edgePoint(s, 6.6);
    assert.ok(!hits(p.x, p.z, 0.42), `furniture blocks the lane at ${s} m`);
  }
});

test('a bench is solid from end to end', () => {
  const firstBench = 14.5;
  const { f } = edgePoint(firstBench, 4.4);
  for (const u of [-1.1, -0.5, 0, 0.5, 1.1]) {
    const [x, , z] = f.at(u, 0, 0);
    assert.ok(hits(x, z, 0.1), `bench is open at ${u}`);
  }
});

test('the street data carries houses, ground and trees', () => {
  const street = JSON.parse(readFileSync(new URL('../public/street/ribeira.json', import.meta.url)));
  assert.ok(street.near.length > 100);
  assert.ok(street.far.length > 4000);
  assert.ok(street.trees.length > 500);
  assert.ok(street.terrain);
});
