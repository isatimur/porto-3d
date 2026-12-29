import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Batch, randomFrom } from '../src/street/batch.js';
import { inside } from '../src/street/houses.js';
import { EDGE_LINE, RIDE_AREA, edgePoint, furnish, furnishUpper, WALL_LENGTH, wallPoint } from '../src/street/quay.js';
import { createSlope, UPPER_AREA } from '../src/street/slope.js';

const { solids } = furnish(new Batch(), randomFrom(7));
const hits = (x, z, r) => solids.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + r);

test('the ride area stays on the land side of the quay edge', () => {
  for (const [x, z] of RIDE_AREA.slice(0, 8)) {
    const nearest = Math.min(...EDGE_LINE.map(([ex, ez]) => Math.hypot(ex - x, ez - z)));
    assert.ok(nearest > 0.8, `${x},${z} is ${nearest.toFixed(2)} m from the edge`);
  }
});

test('points along the wall and the edge lie on opposite sides of the promenade', () => {
  for (let s = 10; s < WALL_LENGTH - 5; s += 10) {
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

const street = JSON.parse(readFileSync(new URL('../public/street/ribeira.json', import.meta.url)));
const slope = createSlope(street.slope);

test('the ramp climbs from the quay to the bridge without a step', () => {
  const route = [[62, -13], [72, -17], [85, -20], [100, -22.5], [120, -27.5], [141, -29], [165, -24]];
  let before = slope.rideHeight(...route[0]);
  assert.ok(before < 0.3);
  for (let i = 1; i < route.length; i++) {
    const [[ax, az], [bx, bz]] = [route[i - 1], route[i]];
    const length = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d <= length; d += 0.5) {
      const [x, z] = [ax + ((bx - ax) * d) / length, az + ((bz - az) * d) / length];
      assert.ok(inside(UPPER_AREA, x, z), `${x.toFixed(1)},${z.toFixed(1)} is off the ramp`);
      const h = slope.rideHeight(x, z);
      assert.ok(Math.abs(h - before) < 0.2, `step of ${(h - before).toFixed(2)} m at ${x.toFixed(1)}`);
      before = h;
    }
  }
  assert.ok(before > 6.5 && before < 8.5);
});

test('the ground does not drop away under a wheel at the edge of the upper street', () => {
  for (let x = 72; x <= 196; x += 0.5) for (let z = -46; z <= -11; z += 0.5) {
    if (!inside(UPPER_AREA, x, z)) continue;
    const here = slope.rideHeight(x, z);
    for (const [dx, dz] of [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) {
      const wheel = slope.rideHeight(x + dx, z + dz, true);
      assert.ok(here - wheel < 1, `${(here - wheel).toFixed(1)} m drop at ${x},${z}`);
    }
  }
});

test('nothing stands in the way from the quay to the ramp', () => {
  const lane = [[40, -3], [85, -20.5], [100, -21.2], [120, -25.2], [141, -28.5]];
  furnishUpper(new Batch(), { leaves: [], solids, heightAt: slope.heightAt }, randomFrom(7));
  for (let i = 1; i < lane.length; i++) for (let t = 0; t <= 1; t += 0.02) {
    const [x, z] = [0, 1].map((k) => lane[i - 1][k] + (lane[i][k] - lane[i - 1][k]) * t);
    assert.ok(!hits(x, z, 0.42), `blocked at ${x.toFixed(0)},${z.toFixed(0)}`);
  }
});

test('the bike cannot fall from the ramp to the lower quay', () => {
  for (let x = 76; x < 132; x += 2) {
    const wallZ = -11 - ((x - 69) / 66.8) * 13.4;
    const open = [-0.5, 0, 0.5].filter((d) => inside(RIDE_AREA, x, wallZ + d) || inside(UPPER_AREA, x, wallZ + d));
    assert.equal(open.length, 0, `open at ${x}`);
  }
});

test('nearly every house beside the street has a measured height', () => {
  const measured = street.near.filter((b) => b.t !== undefined);
  assert.ok(measured.length / street.near.length > 0.95);
  assert.ok(measured.every((b) => b.h >= 2.5 && b.h < 45));
});

test('the street data carries houses, ground and trees', () => {
  assert.ok(street.near.length > 100);
  assert.ok(street.far.length > 4000);
  assert.ok(street.trees.length > 500);
  assert.ok(street.terrain);
});
