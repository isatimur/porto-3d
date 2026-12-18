// createGameVfx: the additive aim and cone options of burst (play-mobile-v3 Phase 4, P4-D17),
// and the unchanged default path (festas.js and game.js pass neither).
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }),
};
const { createGameVfx } = await import('../src/game-vfx.js');

// A small LCG (seed 12345) so every case is deterministic. It returns the same sequence as
// the one that produced DEFAULT8 on the unedited file.
function seeded() {
  let s = 12345;
  let calls = 0;
  const real = Math.random;
  Math.random = () => {
    calls++;
    return (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  };
  return { calls: () => calls, restore: () => { Math.random = real; } };
}

function make() {
  const rng = seeded();
  const v = createGameVfx({ scene: { add() {} } });
  return { v, rng };
}

const live = (v) => {
  const pos = v.points.geometry.attributes.position.array;
  const col = v.points.geometry.attributes.color.array;
  const out = [];
  for (let i = 0; i < 800; i++) if (col[i * 3] > 0) out.push({ x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2] });
  return out;
};

test('cone: every live point flies forward inside aim +- cone, and fans out', () => {
  const { v, rng } = make();
  try {
    v.burst(0, 0, 0, { count: 400, color: 0xffffff, aim: 0, cone: Math.PI / 3 });
    let zMin = Infinity, zMax = -Infinity;
    for (let f = 0; f < 60; f++) {
      v.update(1 / 60);
      for (const p of live(v)) {
        assert.ok(p.x >= 0, `x ${p.x} behind the aim at frame ${f}`);
        zMin = Math.min(zMin, p.z);
        zMax = Math.max(zMax, p.z);
      }
    }
    assert.ok(zMin < -1 && zMax > 1, `a fan, not a line (${zMin}, ${zMax})`);
  } finally { rng.restore(); }
});

test('default: without aim the burst covers the full circle', () => {
  const { v, rng } = make();
  try {
    v.burst(0, 0, 0, { count: 400, color: 0xffffff });
    for (let f = 0; f < 60; f++) v.update(1 / 60);
    const pts = live(v);
    assert.ok(pts.some((p) => p.x < 0) && pts.some((p) => p.x > 0));
  } finally { rng.restore(); }
});

test('default path: six Math.random calls per point, with and without aim', () => {
  for (const opts of [{}, { aim: 0, cone: Math.PI / 3 }]) {
    const { v, rng } = make();
    try {
      const before = rng.calls();
      v.burst(0, 0, 0, { count: 400, color: 0xffffff, ...opts });
      assert.equal(rng.calls() - before, 6 * 400, JSON.stringify(opts));
    } finally { rng.restore(); }
  }
});

// Captured from the unedited file (before the aim edit) with the seed above:
// burst(0, 0, 0, { count: 400, color: 0xffffff }) then update(1 / 60); the first 8 position values.
const DEFAULT8 = [
  1.6974135637283325, 0.39481931924819946, -0.06745708733797073, -0.19527268409729004,
  0.2852783799171448, -0.38514912128448486, -0.8042663931846619, 0.5073565244674683,
];

test('default path: the first eight positions equal the unedited file', () => {
  const { v, rng } = make();
  try {
    v.burst(0, 0, 0, { count: 400, color: 0xffffff });
    v.update(1 / 60);
    const got = Array.from(v.points.geometry.attributes.position.array.slice(0, 8));
    assert.deepEqual(got, DEFAULT8);
  } finally { rng.restore(); }
});

test('aim: Math.PI keeps every live point at x <= 0', () => {
  const { v, rng } = make();
  try {
    v.burst(0, 0, 0, { count: 400, color: 0xffffff, aim: Math.PI, cone: Math.PI / 3 });
    for (let f = 0; f < 60; f++) {
      v.update(1 / 60);
      for (const p of live(v)) assert.ok(p.x <= 1e-6, `x ${p.x}`);
    }
  } finally { rng.restore(); }
});
