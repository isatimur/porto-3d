import test from 'node:test';
import assert from 'node:assert/strict';
import { createBikeState, stepBike, TOP_SPEED } from '../src/bike-physics.js';
import { createStreetIndex } from '../src/street-index.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pullOffDeck } from '../src/buildings.js';
import { createProjection } from '../src/geo.js';
import { unpackFine } from '../src/terrain-fine.js';
import { terracePads } from '../src/terraces.js';
import { createCollider, createOpenWater } from '../src/walk-collide.js';

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const json = (path) => JSON.parse(file(path));

test('one deep point on a shore does not turn the water into land', () => {
  const shore = [[0, 0], [50, 0], [100, 0], [100, 100], [50, 100], [0, 100]];
  const heightAt = (x, z) => (x === 0 && z === 0 ? -9 : x > 80 ? 5 : 0);
  const openWater = createOpenWater([shore], heightAt, 0.5);
  assert.equal(openWater(40, 50), true);
  assert.equal(openWater(90, 50), false);
  assert.equal(openWater(150, 50), false);
});

test('the sea and the Douro are water, the Ribeira quay is not', () => {
  const roads = json('data/roads.json');
  const landmarks = json('data/landmarks.json');
  const heights = { ...json('data/terrain.json'), fine: unpackFine(gunzipSync(file('data/terrain-fine.bin.gz'))) };
  const { project, heightAt, terrain, S } = createProjection(roads.origin, roads.bbox, landmarks.landmarks ?? landmarks, heights);
  const quays = json('cities/porto.json').quay_terraces;
  for (const pad of terracePads(quays, { project, terrain, S })) terrain.addPad(pad);
  const rings = json('data/nature.json').areas.filter((a) => a.k === 'water' && a.r?.length).map((a) => a.r[0].map(([lat, lon]) => project(lat, lon)));
  const openWater = createOpenWater(rings, heightAt, 0.5);
  const water = { sea: [41.15, -8.69], foz: [41.147, -8.68], leca: [41.175, -8.7], ribeira: [41.1397, -8.6125], arrabida: [41.1465, -8.6405] };
  for (const [name, [lat, lon]] of Object.entries(water)) {
    const at = project(lat, lon);
    assert.equal(openWater(at.x, at.z), true, name);
  }
  const outline = quays[0].outline.map(([lat, lon]) => project(lat, lon));
  const quay = createCollider([outline]);
  const river = createCollider(rings);
  const [xs, zs] = [outline.map((p) => p.x), outline.map((p) => p.z)];
  let shared = 0;
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.5) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.5) {
    if (!quay.inside(x, z) || !river.inside(x, z)) continue;
    shared += 1;
    assert.equal(openWater(x, z), false, `the quay is water at ${x.toFixed(1)},${z.toFixed(1)}`);
  }
  assert.ok(shared > 50, `${shared} points on the quay lie inside the mapped river`);
});

const IDLE = { throttle: 0, turn: 0, sprint: false, brake: false, grade: 0 };
const ride = (input, seconds, from = createBikeState()) => {
  let s = from;
  for (let i = 0; i < seconds * 60; i++) s = stepBike(s, { ...IDLE, ...input }, 1 / 60);
  return s;
};
const kmh = (s) => s.speed * 3.6;

test('a flat street settles near the 25 km/h assist limit', () => {
  const s = ride({ throttle: 1 }, 40);
  assert.ok(kmh(s) > 22 && kmh(s) < 30, `${kmh(s)} km/h`);
});

test('a hill slows the rider, but never to a stop', () => {
  const flat = ride({ throttle: 1 }, 40);
  const hill = ride({ throttle: 1, grade: 0.1 }, 40);
  const wall = ride({ throttle: 1, grade: 0.25 }, 40);
  assert.ok(hill.speed < flat.speed * 0.7);
  assert.ok(wall.speed > 0.5 && wall.speed < hill.speed);
});

test('a parked bike waits on a downhill, a moving one rolls up to the top speed', () => {
  assert.equal(ride({ grade: -0.12 }, 5).speed, 0);
  const s = ride({ grade: -0.12 }, 60, { ...createBikeState(), speed: 1 });
  assert.ok(s.speed > 10);
  assert.ok(ride({ throttle: 1, sprint: true, grade: -0.3 }, 60).speed <= TOP_SPEED);
});

test('with no input the bike rests on the flat and on an uphill', () => {
  assert.equal(ride({}, 3).speed, 0);
  assert.equal(ride({ grade: 0.1 }, 10, { ...createBikeState(), speed: 5 }).speed, 0);
});

test('the brake stops the bike and does not reverse it', () => {
  assert.equal(ride({ brake: true, grade: -0.1 }, 4, { ...createBikeState(), speed: 9 }).speed, 0);
});

test('a right turn leans right, and tightens at low speed', () => {
  const slow = ride({ turn: 1 }, 0.5, { ...createBikeState(), speed: 2 });
  const fast = ride({ turn: 1, throttle: 1 }, 0.5, { ...createBikeState(), speed: 8 });
  assert.ok(slow.yawRate > 0 && fast.lean > 0);
  assert.ok(slow.steer > fast.steer);
});

const way = (start, n, t, widthM = 8) => ({ start, n, t, widthM });
const net = {
  S: 0.25,
  X: [0, 100, 50, 50, 0, 100, 80, 95],
  Y: [0, 0, 0, 0, 0, 0, 12, 12],
  Z: [0, 0, -40, 40, 5, 5, 2, 2],
  ways: [
    way(0, 2, { hw: 'residential', name: 'Rua A' }),
    way(2, 2, { hw: 'residential', name: 'Rua B', ow: 1 }),
    way(4, 2, { hw: 'primary', name: 'Túnel C', tu: 1 }),
    way(6, 2, { hw: 'footway', name: 'Ponte D', br: 'yes' }),
  ],
};
const streets = createStreetIndex(net);

test('names the street under the bike and the nearest cross street', () => {
  assert.deepEqual(streets.streetAt(40, 0, 1), { name: 'Rua A', cross: 'Rua B' });
  assert.deepEqual(streets.streetAt(5, 0, 1), { name: 'Rua A', cross: null });
  assert.equal(streets.streetAt(900, 0, 900), null);
});

test('tells the two decks of a bridge apart by height', () => {
  assert.equal(streets.streetAt(88, 12, 2).name, 'Ponte D');
  assert.equal(streets.streetAt(88, 0, 2).name, 'Rua A');
});

test('a house corner on a bridge deck moves back toward its house, the rest stays', () => {
  const deck = [{ x: -2, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 100 }, { x: -2, z: 100 }];
  const house = [{ x: -1, z: 50 }, { x: 20, z: 40 }, { x: 20, z: 60 }];
  pullOffDeck(house, 13, 50, deck);
  assert.ok(house[0].x >= 2 && house[0].x < 4, `${house[0].x}`);
  assert.deepEqual(house.slice(1), [{ x: 20, z: 40 }, { x: 20, z: 60 }]);
});

test('starts on the right-hand side, along the wanted heading', () => {
  const east = streets.laneStart(20, 3, { heading: Math.PI / 2 });
  assert.ok(Math.abs(east.heading - Math.PI / 2) < 1e-9);
  assert.ok(east.z > 0);
  const west = streets.laneStart(20, 3, { heading: -Math.PI / 2 });
  assert.ok(Math.abs(west.heading + Math.PI / 2) < 1e-9);
  assert.ok(west.z < 0);
});

test('a one-way street keeps its direction, and a blocked start is refused', () => {
  const s = streets.laneStart(50, 30, { street: 'Rua B' });
  assert.equal(s.name, 'Rua B');
  assert.ok(Math.abs(Math.abs(s.heading) - Math.PI) < 1e-9);
  assert.equal(streets.laneStart(20, 3, { accept: () => false }), null);
});

test('a nearby street that runs the wanted way beats the nearest one', () => {
  assert.equal(streets.laneStart(49, 4, { heading: Math.PI / 2 }).name, 'Rua A');
  assert.equal(streets.laneStart(49, 4).name, 'Rua B');
});
