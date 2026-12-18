import test from 'node:test';
import assert from 'node:assert/strict';
import { flySpeed, roofFloor, liftToFloor } from '../src/fly-math.js';

const L = { perHeight: 0.35, min: 7, max: 24 };

test('flySpeed holds the minimum at street height and the maximum high up', () => {
  assert.equal(flySpeed(0, 1, L), 7);
  assert.equal(flySpeed(-5, 1, L), 7);
  assert.equal(flySpeed(40, 1, L), 14);
  assert.equal(flySpeed(5000, 1, L), 24);
});

test('flySpeed applies the multiplier after the clamp', () => {
  assert.equal(flySpeed(0, 3, L), 21);
  assert.ok(Math.abs(flySpeed(5000, 0.3, L) - 7.2) < 1e-9);
});

test('roofFloor reads the roof under and ahead of the camera', () => {
  const roofAt = (x) => (x > 10 ? 50 : 5);
  assert.equal(roofFloor(roofAt, 0, 0, 0, 0, 0.6, 1.5), 6.5);
  // 20 u/s for 0.6 s reaches x = 12, a tall roof
  assert.equal(roofFloor(roofAt, 0, 0, 20, 0, 0.6, 1.5), 51.5);
  // moving away from the roof
  assert.equal(roofFloor(roofAt, 0, 0, -20, 0, 0.6, 1.5), 6.5);
});

test('liftToFloor never lowers and never stays far under the floor', () => {
  assert.equal(liftToFloor(30, 20, 0.016, 0.1), 30);
  const y = liftToFloor(0, 100, 0.016, 0.1);
  assert.ok(y >= 99.5 && y <= 100);
  const y2 = liftToFloor(95, 100, 0.016, 0.1, 10);
  assert.ok(y2 > 95 && y2 < 100);
});
